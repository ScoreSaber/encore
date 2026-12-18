import { z } from 'zod';

import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Readable } from 'node:stream';
import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxFollowRedirects = 20;

type NodeFetchInit = {
   method?: string;
   headers?: HeadersInit;
   body?: string | URLSearchParams | Blob | ArrayBuffer | ArrayBufferView | null;
   redirect?: RequestRedirect;
   signal?: AbortSignal | null;
};

function combineAbortSignals(signals: Iterable<AbortSignal>): AbortSignal {
   const controller = new AbortController();
   const list = [...signals];
   for (const signal of list) {
      if (signal.aborted) {
         controller.abort(signal.reason);
         return controller.signal;
      }
   }

   const cleanups: Array<() => void> = [];
   const detachAll = () => {
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
   };

   for (const signal of list) {
      const onAbort = () => {
         detachAll();
         controller.abort(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      cleanups.push(() => signal.removeEventListener('abort', onAbort));
   }

   return controller.signal;
}

class SimpleHeaders {
   private readonly map = new Map<string, string>();

   constructor(incoming: IncomingHttpHeaders) {
      for (const [key, value] of Object.entries(incoming)) {
         if (value === undefined) continue;
         this.map.set(key.toLowerCase(), Array.isArray(value) ? value.join(', ') : value);
      }
   }

   get(name: string) {
      return this.map.get(name.toLowerCase()) ?? null;
   }

   has(name: string) {
      return this.map.has(name.toLowerCase());
   }

   entries() {
      return this.map.entries();
   }

   keys() {
      return this.map.keys();
   }

   values() {
      return this.map.values();
   }

   forEach(callback: (value: string, key: string, parent: SimpleHeaders) => void) {
      for (const [key, value] of this.map) callback(value, key, this);
   }

   [Symbol.iterator]() {
      return this.map.entries();
   }
}

function abortError(signal: AbortSignal) {
   if (signal.reason instanceof Error) return signal.reason;
   const error = new Error('The operation was aborted', { cause: signal.reason });
   error.name = 'AbortError';
   return error;
}

function normalizeRequestHeaders(headers?: HeadersInit) {
   const normalized = new Map<string, string>();
   if (!headers) return normalized;
   for (const [key, value] of Symbol.iterator in headers ? headers : Object.entries(headers)) normalized.set(key.toLowerCase(), value);
   return normalized;
}

async function serializeRequestBody(body: NodeFetchInit['body'], headers: Map<string, string>) {
   if (body === null || body === undefined) return null;
   if (body instanceof URLSearchParams) {
      if (!headers.get('content-type')) headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
      return Buffer.from(body.toString(), 'utf8');
   }
   if (body instanceof Blob) {
      if (body.type && !headers.get('content-type')) headers.set('content-type', body.type);
      return Buffer.from(await body.arrayBuffer());
   }
   if (body instanceof ArrayBuffer) return Buffer.from(body);
   if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
   return Buffer.from(body, 'utf8');
}

function createResponseBodyStream(source: Readable, signal?: AbortSignal) {
   let closed = false;
   let detach = () => {};

   return new NodeReadableStream<Uint8Array>({
      start(controller) {
         source.pause();
         if (signal) {
            const onAbort = () => {
               if (closed) return;
               closed = true;
               detach();
               const error = abortError(signal);
               source.destroy(error);
               controller.error(error);
            };
            if (signal.aborted) {
               onAbort();
               return;
            }
            signal.addEventListener('abort', onAbort, { once: true });
            detach = () => signal.removeEventListener('abort', onAbort);
         }

         source.on('data', (chunk: Buffer) => {
            if (closed) return;
            controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
            if ((controller.desiredSize ?? 0) <= 0) source.pause();
         });

         source.once('end', () => {
            if (closed) return;
            closed = true;
            detach();
            controller.close();
         });

         source.once('error', (error) => {
            if (closed) return;
            closed = true;
            detach();
            controller.error(error);
         });
      },
      pull() {
         if (!closed) source.resume();
      },
      cancel() {
         closed = true;
         detach();
         source.destroy();
      }
   });
}

function createFetchResponse(incoming: IncomingMessage, finalUrl: string, method: string, redirected: boolean, signal?: AbortSignal) {
   const status = incoming.statusCode ?? 0;
   const statusText = incoming.statusMessage ?? '';
   const rawHeaders = { ...incoming.headers };
   const encoding = rawHeaders['content-encoding']?.trim().toLowerCase() ?? '';
   const noBody = method === 'HEAD' || status === 204 || status === 205 || status === 304;

   let stream: Readable = incoming;
   if (!noBody && (encoding === 'gzip' || encoding === 'x-gzip' || encoding === 'deflate' || encoding === 'br')) {
      const decoder = encoding === 'br' ? createBrotliDecompress() : encoding === 'deflate' ? createInflate() : createGunzip();
      incoming.on('error', (error) => decoder.destroy(error));
      decoder.on('close', () => {
         if (!incoming.destroyed) incoming.destroy();
      });
      stream = incoming.pipe(decoder);
      delete rawHeaders['content-encoding'];
      delete rawHeaders['content-length'];
   } else if (noBody) {
      incoming.resume();
   }

   const headers = new SimpleHeaders(rawHeaders);
   const body = noBody ? null : createResponseBodyStream(stream, signal);
   let used = false;

   async function readAllBytes() {
      if (used) throw new TypeError('Body has already been consumed');
      used = true;
      if (!body) return new Uint8Array(0);
      const reader = body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
         const { done, value } = await reader.read();
         if (done) break;
         chunks.push(value);
         total += value.byteLength;
      }
      const combined = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
         combined.set(chunk, offset);
         offset += chunk.byteLength;
      }
      return combined;
   }

   return {
      ok: status >= 200 && status < 300,
      status,
      statusText,
      url: finalUrl,
      redirected,
      type: 'basic',
      headers,
      body,
      get bodyUsed() {
         return used || Boolean(body?.locked);
      },
      async arrayBuffer() {
         const bytes = await readAllBytes();
         return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      },
      async bytes() {
         return readAllBytes();
      },
      async text() {
         return new TextDecoder().decode(await readAllBytes());
      },
      async json() {
         return z.json().parse(JSON.parse(new TextDecoder().decode(await readAllBytes())));
      }
   };
}

function sendSingleRequest(url: URL, method: string, headers: Map<string, string>, body: Buffer | null, signal?: AbortSignal) {
   return new Promise<IncomingMessage>((resolve, reject) => {
      if (signal?.aborted) {
         reject(abortError(signal));
         return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
         reject(new TypeError(`Unsupported protocol: ${url.protocol}`));
         return;
      }

      const requestFn = url.protocol === 'https:' ? httpsRequest : httpRequest;
      const reqHeaders = Object.fromEntries(headers);
      if (!reqHeaders['accept-encoding']) reqHeaders['accept-encoding'] = 'gzip, deflate, br';
      reqHeaders['user-agent'] ??= 'node';
      if (body && !reqHeaders['content-length']) reqHeaders['content-length'] = String(body.byteLength);

      let settled = false;
      let detach = () => {};
      const finish = (callback: () => void) => {
         if (settled) return;
         settled = true;
         detach();
         callback();
      };

      const req = requestFn(url, { method, headers: reqHeaders }, (res) => {
         finish(() => resolve(res));
      });

      if (signal) {
         const onAbort = () => {
            const error = abortError(signal);
            req.destroy(error);
            finish(() => reject(error));
         };
         signal.addEventListener('abort', onAbort, { once: true });
         detach = () => signal.removeEventListener('abort', onAbort);
      }
      req.once('error', (error) => finish(() => reject(error)));

      if (body && body.byteLength > 0) req.end(body);
      else req.end();
   });
}

function createNodeHttpFetch() {
   return async function nodeHttpFetch(input: string | URL, init?: NodeFetchInit) {
      let url = new URL(input);
      let method = (init?.method ?? 'GET').toUpperCase();
      const headers = normalizeRequestHeaders(init?.headers);
      let body = await serializeRequestBody(init?.body, headers);
      const redirectMode = init?.redirect ?? 'follow';
      const signal = init?.signal ?? undefined;
      let redirected = false;

      for (let hop = 0; hop <= maxFollowRedirects; hop += 1) {
         const incoming = await sendSingleRequest(url, method, headers, body, signal);
         const status = incoming.statusCode ?? 0;

         if (!redirectStatuses.has(status) || redirectMode === 'manual') {
            return createFetchResponse(incoming, url.href, method, redirected, signal);
         }

         incoming.resume();
         if (redirectMode === 'error') {
            throw new TypeError(`Redirect blocked (HTTP ${status})`);
         }

         const location = incoming.headers.location;
         if (!location) {
            return createFetchResponse(incoming, url.href, method, redirected, signal);
         }

         const nextUrl = new URL(location, url);
         if (nextUrl.origin !== url.origin) headers.delete('authorization');
         if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
            method = 'GET';
            body = null;
            headers.delete('content-type');
            headers.delete('content-length');
         }
         url = nextUrl;
         redirected = true;
      }

      throw new TypeError('Too many redirects');
   };
}

export function installMobileRuntimePolyfills() {
   if (!Object.hasOwn(AbortSignal, 'any')) {
      Object.defineProperty(AbortSignal, 'any', {
         value: combineAbortSignals,
         writable: true,
         configurable: true
      });
   }

   if (!('WebAssembly' in globalThis)) {
      Object.defineProperty(globalThis, 'fetch', {
         value: createNodeHttpFetch(),
         writable: true,
         configurable: true
      });
   }
}
