import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToNumberLE } from '@noble/curves/utils.js';
import { adbGeneratePublicKey } from '@yume-chan/adb';
import { Result } from 'better-result';

import { createAdbCertificate } from '@/lib/android/adb-tls';
import { createProblem } from '@/lib/errors';

import { createCipheriv, createDecipheriv, createHash, createPrivateKey, hkdfSync, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { connect, type TLSSocket } from 'node:tls';

const { Point } = ed25519;
const { Fn } = Point;
const spakeM = Point.fromHex('5ada7e4bf6ddd9adb6626d32131c6b5c51a1e347a3478f53cfcf441b88eed12e');
const spakeN = Point.fromHex('10e3df0ae37d8e7a99b5fe74b44672103dbddcbd06af680d71329a11693bc778');
const clientName = Buffer.from('adb pair client\0');
const serverName = Buffer.from('adb pair server\0');
const packetVersion = 1;
const spakeMessage = 0;
const peerInfoMessage = 1;
const peerInfoSize = 8192;
const maxPayloadSize = peerInfoSize * 2;
const tagSize = 16;

export async function pairAdbDevice(options: { host: string; port: number; code: string; privateKey: Uint8Array }) {
   const key = createPrivateKey({ key: Buffer.from(options.privateKey), format: 'der', type: 'pkcs8' });
   const socket = connect({
      host: options.host,
      port: options.port,
      key: key.export({ type: 'pkcs8', format: 'pem' }),
      cert: createAdbCertificate(key).toString(),
      minVersion: 'TLSv1.3',
      rejectUnauthorized: false
   });
   const deadline = setTimeout(() => socket.destroy(new Error('Pairing timed out')), 20_000);

   const paired = await Result.tryPromise({
      try: async () => {
         await once(socket, 'secureConnect');
         const read = createReader(socket);
         const password = Buffer.concat([Buffer.from(options.code), socket.exportKeyingMaterial(64, 'adb-label\0', Buffer.alloc(0))]);
         const spake = startSpake2(password);
         socket.write(packet(spakeMessage, spake.message));
         const cipherKey = spake.finish(await readPacket(read, spakeMessage));

         const peerInfo = Buffer.alloc(peerInfoSize);
         peerInfo.write(`${Buffer.from(adbGeneratePublicKey(options.privateKey)).toString('base64')} Encore`, 1);
         socket.write(packet(peerInfoMessage, seal(cipherKey, peerInfo)));
         if (open(cipherKey, await readPacket(read, peerInfoMessage)).length !== peerInfoSize) {
            throw new Error('The headset sent an invalid pairing response');
         }
      },
      catch: (cause) => createProblem('android.adb.pair-failed', { cause })
   });
   clearTimeout(deadline);
   socket.destroy();
   return paired;
}

function startSpake2(password: Uint8Array) {
   const passwordHash = createHash('sha512').update(password).digest();
   const passwordScalar = Fn.create(bytesToNumberLE(passwordHash));
   const mask = (point: typeof spakeM) => point.clearCofactor().multiply(Fn.div(passwordScalar, 8n));
   const secret = Fn.create(bytesToNumberLE(randomBytes(64)));
   const message = Point.BASE.multiply(Fn.create(8n * secret))
      .add(mask(spakeM))
      .toBytes();

   return {
      message,
      finish(theirs: Uint8Array) {
         const shared = Point.fromBytes(theirs).subtract(mask(spakeN)).clearCofactor().multiply(secret).toBytes();
         const transcript = createHash('sha512');
         for (const part of [clientName, serverName, message, theirs, shared, passwordHash]) {
            const length = Buffer.alloc(8);
            length.writeBigUInt64LE(BigInt(part.length));
            transcript.update(length).update(part);
         }
         return new Uint8Array(hkdfSync('sha256', transcript.digest(), Buffer.alloc(0), 'adb pairing_auth aes-128-gcm key', 16));
      }
   };
}

function seal(key: Uint8Array, plaintext: Uint8Array) {
   const cipher = createCipheriv('aes-128-gcm', key, Buffer.alloc(12));
   return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

function open(key: Uint8Array, sealed: Buffer) {
   const decipher = createDecipheriv('aes-128-gcm', key, Buffer.alloc(12));
   decipher.setAuthTag(sealed.subarray(-tagSize));
   return Buffer.concat([decipher.update(sealed.subarray(0, -tagSize)), decipher.final()]);
}

function packet(type: number, payload: Uint8Array) {
   const header = Buffer.alloc(6);
   header.writeUInt8(packetVersion, 0);
   header.writeUInt8(type, 1);
   header.writeUInt32BE(payload.length, 2);
   return Buffer.concat([header, payload]);
}

async function readPacket(read: (size: number) => Promise<Buffer>, type: number) {
   const header = await read(6);
   const size = header.readUInt32BE(2);
   if (header.readUInt8(0) !== packetVersion || header.readUInt8(1) !== type || size === 0 || size > maxPayloadSize) {
      throw new Error('The headset sent an unexpected pairing packet');
   }
   return read(size);
}

function createReader(socket: TLSSocket) {
   const chunks = (async function* () {
      for await (const chunk of socket) {
         if (chunk instanceof Buffer) yield chunk;
      }
   })();
   let buffered = Buffer.alloc(0);
   return async (size: number) => {
      while (buffered.length < size) {
         const next = await chunks.next();
         if (next.done) throw new Error('The headset closed the pairing connection');
         buffered = Buffer.concat([buffered, next.value]);
      }
      const read = buffered.subarray(0, size);
      buffered = buffered.subarray(size);
      return read;
   };
}
