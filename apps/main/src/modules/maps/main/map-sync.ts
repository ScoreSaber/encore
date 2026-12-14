import { Result } from 'better-result';
import { z } from 'zod';

import { createProblem, type Problem } from '@/lib/errors';
import { writeFileAtomic } from '@/lib/filesystem/atomic-write';
import { translate } from '@/lib/messages';
import { mapsApi, mapSyncApi } from '@/modules/maps/api';
import type { LocalMapSummary, MapSyncPreview, MapSyncRequest, MapSyncSide, MapSyncStarted } from '@/modules/maps/contract';
import type { OperationRegistry } from '@/modules/operations/main/operation-registry';
import { profileApi } from '@/modules/profile/api';
import type { ProfileFile } from '@/modules/profile/contract';
import { mergeProfile } from '@/modules/profile/main/profile-merge';
import { demoTargetId, localTargetId } from '@/modules/targets/contract';
import type { TargetRegistry } from '@/modules/targets/main/target-registry';

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type Transfer = { map: LocalMapSummary; from: MapSyncSide; to: MapSyncSide };
type ProfilePlan = { files: ProfileFile[]; problem: string | null };
type ProfileSyncOutcome = { merged: number; failed: ProfileFile[]; lastProblem: Problem | null };
type MapSyncOperationResult = { mapCount: number; bytes: number; files: number; failed: number; profileFailed?: ProfileFile[] };

const ancestorsSchema = z.record(z.string(), z.string());

export function createMapSyncService(options: {
   registry: Pick<TargetRegistry, 'callTarget' | 'downloadTarget' | 'hostOf' | 'uploadTarget'>;
   operations: OperationRegistry;
   stagingRoot: string;
   ancestorRoot: string;
}) {
   const { registry } = options;

   async function preview(request: MapSyncRequest): Promise<MapSyncPreview> {
      const delegated = delegation(request);
      if (delegated) {
         const previewed = await registry.callTarget(mapSyncApi, 'preview', delegated.remoteId, delegated.request);
         if (previewed.status === 'ok') return { ...previewed.value, runsOn: delegated.remoteId };
      }

      const [planned, profile] = await Promise.all([plan(request), planProfile(request)]);
      if (Result.isError(planned)) return { toFirst: 0, toSecond: 0, problem: planned.error.message, runsOn: null };
      return {
         problem: null,
         runsOn: null,
         profile: profile ? { problem: profile.problem } : undefined,
         toSecond: planned.value.filter((transfer) => transfer.to === request.second).length,
         toFirst: planned.value.filter((transfer) => transfer.to === request.first).length
      };
   }

   async function start(request: MapSyncRequest): Promise<Result<MapSyncStarted, Problem>> {
      const delegated = delegation(request);
      if (delegated) {
         const started = await registry.callTarget(mapSyncApi, 'start', delegated.remoteId, delegated.request);
         if (started.status === 'ok') {
            return started.value.ok
               ? Result.ok({ targetId: delegated.remoteId, operation: started.value.value.operation })
               : Result.err(started.value.error);
         }
      }

      const [planned, profile] = await Promise.all([plan(request), planProfile(request)]);
      if (Result.isError(planned)) return planned;
      if (planned.value.length === 0 && profile?.problem) {
         return Result.err({ code: 'profile.game-running', message: profile.problem });
      }
      return Result.ok({
         targetId: localTargetId,
         operation: startTransfers(request, planned.value, profile && !profile.problem ? profile.files : [])
      });
   }

   function delegation(request: MapSyncRequest) {
      const first = registry.hostOf(request.first.targetId);
      const second = registry.hostOf(request.second.targetId);
      if (!first || !second || first.remoteId !== second.remoteId) return null;
      return {
         remoteId: first.remoteId,
         request: { first: { ...request.first, targetId: first.hostedTargetId }, second: { ...request.second, targetId: second.hostedTargetId } }
      };
   }

   function plan(request: MapSyncRequest) {
      return Result.gen(async function* () {
         const listings = await Promise.all([listMaps(request.first), listMaps(request.second)]);
         const [first, second] = yield* Result.all(listings);
         const inFirst = new Set(first.map((map) => map.hash));
         const inSecond = new Set(second.map((map) => map.hash));
         return Result.ok<Transfer[]>([
            ...first.filter((map) => !inSecond.has(map.hash)).map((map) => ({ map, from: request.first, to: request.second })),
            ...second.filter((map) => !inFirst.has(map.hash)).map((map) => ({ map, from: request.second, to: request.first }))
         ]);
      });
   }

   async function listMaps(side: MapSyncSide) {
      if (side.targetId === demoTargetId) return Result.err(createProblem('maps.sync.unsupported'));
      const listed = await registry.callTarget(mapsApi, 'list', side.targetId, { installId: side.installId });
      if (listed.status === 'unavailable') return Result.err(listed.error);
      if (listed.status !== 'ok') return Result.err(createProblem('maps.sync.unsupported'));
      if (listed.value.status !== 'ready') return Result.err(createProblem('maps.sync.loading'));
      const usable = listed.value.maps.filter((map) => map.hash && !map.problem);
      return Result.ok([...new Map(usable.map((map) => [map.hash, map])).values()]);
   }

   async function planProfile(request: MapSyncRequest): Promise<ProfilePlan | null> {
      if (request.first.targetId === request.second.targetId) return null;
      const [first, second] = await Promise.all(
         [request.first, request.second].map(async (side) => {
            const status = await registry.callTarget(profileApi, 'status', side.targetId, { installId: side.installId });
            return status.status === 'ok' ? status.value : null;
         })
      );
      const files = first && second ? first.files.filter((name) => second.files.includes(name)) : [];
      return first && second && files.length > 0 ? { files, problem: first.problem ?? second.problem } : null;
   }

   function startTransfers(request: MapSyncRequest, transfers: Transfer[], profileFiles: ProfileFile[]) {
      const totalBytes = transfers.reduce((total, transfer) => total + transfer.map.sizeBytes, 0);
      return options.operations.start(
         {
            kind: 'copy',
            title: translate('maps.sync.title'),
            progress: { phase: 'preparing', current: 0, total: totalBytes, percent: 0, unit: 'bytes' },
            metadata: { mapCount: transfers.length }
         },
         async (operationId, signal) => {
            const ran = await Result.tryPromise(() => run(operationId, request, transfers, profileFiles, totalBytes, signal));
            if (Result.isError(ran)) options.operations.fail(operationId, createProblem('maps.sync.failed', { cause: ran.error }));
         }
      );
   }

   async function run(
      operationId: string,
      request: MapSyncRequest,
      transfers: Transfer[],
      profileFiles: ProfileFile[],
      totalBytes: number,
      signal: AbortSignal
   ) {
      const staging = join(options.stagingRoot, randomUUID());
      await mkdir(staging, { recursive: true });
      let copied = 0;
      let doneBytes = 0;
      let lastProblem: Problem | null = null;
      let profileOutcome: ProfileSyncOutcome = { merged: 0, failed: [], lastProblem: null };
      const report = (message: string, inFlight: number) =>
         options.operations.update(operationId, {
            message,
            progress: {
               phase: 'copying',
               current: doneBytes + inFlight,
               total: totalBytes,
               percent: totalBytes > 0 ? Math.min(100, Math.round(((doneBytes + inFlight) / totalBytes) * 100)) : 0,
               unit: 'bytes'
            }
         });

      try {
         for (const [index, transfer] of transfers.entries()) {
            if (signal.aborted) break;
            const { map } = transfer;
            const archive = join(staging, `${index}.zip`);
            report(map.title, 0);
            let watchingArchive = true;
            const watching = setInterval(() => {
               void Result.tryPromise(() => stat(archive)).then((info) => {
                  if (watchingArchive && !signal.aborted && Result.isOk(info)) {
                     report(map.title, Math.min(info.value.size, map.sizeBytes) / 2);
                  }
               });
            }, 500);
            const stopWatching = () => {
               watchingArchive = false;
               clearInterval(watching);
            };
            const copiedMap = await copy(transfer, archive, signal, () => {
               stopWatching();
               report(map.title, map.sizeBytes / 2);
            }).finally(stopWatching);
            await rm(archive, { force: true });
            if (Result.isOk(copiedMap)) copied += 1;
            else if (!signal.aborted) lastProblem = copiedMap.error;
            doneBytes += map.sizeBytes;
            report(map.title, 0);
         }
         if (!signal.aborted && profileFiles.length > 0) {
            report(translate('maps.sync.merging'), 0);
            profileOutcome = await syncProfiles(request, profileFiles, staging, signal);
         }
      } finally {
         await rm(staging, { recursive: true, force: true });
      }

      if (signal.aborted) return;
      if (transfers.length > 0 && copied === 0 && lastProblem) return options.operations.fail(operationId, lastProblem);
      if (transfers.length === 0 && profileFiles.length > 0 && profileOutcome.merged === 0 && profileOutcome.failed.length > 0) {
         return options.operations.fail(
            operationId,
            profileOutcome.lastProblem ?? createProblem('profile.write-failed', { path: profileOutcome.failed[0] ?? 'PlayerData.dat' })
         );
      }
      const outcome: MapSyncOperationResult = {
         mapCount: copied,
         bytes: doneBytes,
         files: copied,
         failed: transfers.length - copied
      };
      if (profileOutcome.failed.length > 0) outcome.profileFailed = profileOutcome.failed;
      options.operations.complete(operationId, outcome);
   }

   async function copy({ map, from, to }: Transfer, archive: string, signal: AbortSignal, onRead: () => void): Promise<Result<number, Problem>> {
      const downloaded = await registry.downloadTarget(
         mapsApi,
         'exportArchive',
         from.targetId,
         { installId: from.installId, mapId: map.id },
         archive,
         signal
      );
      if (downloaded.status === 'unavailable') return Result.err(createProblem('maps.sync.read-failed', { cause: downloaded.error.message }));
      if (downloaded.status !== 'ok') return Result.err(createProblem('maps.sync.unsupported'));
      if (signal.aborted) return Result.err(createProblem('maps.sync.cancelled'));
      onRead();

      const uploaded = await registry.uploadTarget(
         mapsApi,
         'importArchive',
         to.targetId,
         { installId: to.installId },
         { path: archive, sizeBytes: downloaded.value.sizeBytes },
         signal
      );
      if (uploaded.status === 'unavailable') return Result.err(createProblem('maps.sync.write-failed', { cause: uploaded.error.message }));
      if (uploaded.status !== 'ok') return Result.err(createProblem('maps.sync.unsupported'));
      return Result.ok(downloaded.value.sizeBytes);
   }

   async function syncProfiles(request: MapSyncRequest, files: ProfileFile[], staging: string, signal: AbortSignal) {
      const sideKey = (side: MapSyncSide) => `${side.targetId}\0${side.installId}`;
      const pair = [sideKey(request.first), sideKey(request.second)].sort().join('\0');
      const ancestorsPath = join(options.ancestorRoot, `${sha1(pair).slice(0, 32)}.json`);
      const stored = await Result.tryPromise(async () => ancestorsSchema.parse(JSON.parse(await readFile(ancestorsPath, 'utf8'))));
      const ancestors = Result.isOk(stored) ? stored.value : {};
      const failed: ProfileFile[] = [];
      let merged = 0;
      let lastProblem: Problem | null = null;

      const download = async (side: MapSyncSide, name: ProfileFile, path: string): Promise<Result<{ text: string; hash: string }, Problem>> => {
         const downloaded = await registry.downloadTarget(profileApi, 'read', side.targetId, { installId: side.installId, name }, path, signal);
         if (downloaded.status === 'unavailable') return Result.err(downloaded.error);
         if (downloaded.status !== 'ok') return Result.err(createProblem('profile.missing', { path: name }));
         const raw = await Result.tryPromise(() => readFile(path));
         if (Result.isError(raw)) return Result.err(createProblem('profile.missing', { path: name }));
         return Result.ok({ text: raw.value.toString('utf8'), hash: sha1(raw.value) });
      };
      const upload = async (
         side: MapSyncSide,
         name: ProfileFile,
         original: { text: string; hash: string },
         next: { text: string; matchesBase: boolean },
         path: string
      ): Promise<Result<string, Problem>> => {
         if (next.matchesBase) return Result.ok(original.text);
         await writeFile(path, next.text);
         const uploaded = await registry.uploadTarget(
            profileApi,
            'write',
            side.targetId,
            { installId: side.installId, name, expected: original.hash },
            { path, sizeBytes: Buffer.byteLength(next.text) },
            signal
         );
         if (uploaded.status === 'unavailable') return Result.err(uploaded.error);
         if (uploaded.status !== 'ok') return Result.err(createProblem('profile.write-failed', { path: name }));
         return Result.ok(next.text);
      };

      for (const name of files) {
         if (signal.aborted) break;
         const [first, second] = await Promise.all([
            download(request.first, name, join(staging, `first-${name}`)),
            download(request.second, name, join(staging, `second-${name}`))
         ]);
         if (Result.isError(first) || Result.isError(second)) {
            failed.push(name);
            lastProblem = Result.isError(first) ? first.error : Result.isError(second) ? second.error : lastProblem;
            continue;
         }

         const [firstKey, secondKey] = [`${sideKey(request.first)}\0${name}`, `${sideKey(request.second)}\0${name}`];
         const toFirst = mergeProfile(name, { base: first.value.text, incoming: second.value.text, ancestor: ancestors[secondKey] ?? null });
         const toSecond = toFirst
            ? mergeProfile(name, { base: second.value.text, incoming: toFirst.text, ancestor: ancestors[firstKey] ?? null })
            : null;
         if (!toFirst || !toSecond) {
            failed.push(name);
            lastProblem = createProblem('profile.invalid', { path: name });
            continue;
         }

         const [firstNow, secondNow] = await Promise.all([
            upload(request.first, name, first.value, toFirst, join(staging, `first-${name}.merged`)),
            upload(request.second, name, second.value, toSecond, join(staging, `second-${name}.merged`))
         ]);
         if (Result.isOk(firstNow) && Result.isOk(secondNow)) {
            merged += 1;
         } else {
            failed.push(name);
            lastProblem = Result.isError(firstNow) ? firstNow.error : Result.isError(secondNow) ? secondNow.error : lastProblem;
         }

         if (name === 'PlayerData.dat') {
            if (Result.isOk(secondNow)) ancestors[firstKey] = Result.isOk(firstNow) ? firstNow.value : first.value.text;
            if (Result.isOk(firstNow)) ancestors[secondKey] = Result.isOk(secondNow) ? secondNow.value : second.value.text;
            if (Result.isOk(firstNow) || Result.isOk(secondNow)) await writeFileAtomic(ancestorsPath, JSON.stringify(ancestors));
         }
      }

      return { merged, failed, lastProblem };
   }

   return { preview, start };
}

function sha1(contents: string | Buffer) {
   return createHash('sha1').update(contents).digest('hex');
}
