import { Result } from 'better-result';

import { extractZipArchive } from '@/lib/content/archive-extraction';
import type { ArchiveInspection } from '@/lib/content/archive-inspection';
import { downloadContent, type DownloadedContent } from '@/lib/content/content-download';
import { verifyFileHash } from '@/lib/content/content-hash';
import type { ContentHash, ContentProblem } from '@/lib/content/contract';
import { createProblem, type Problem } from '@/lib/errors';
import { removeQuietly } from '@/lib/filesystem/path';
import { downloadHostsFor, resolveHttpsUrl } from '@/lib/http/url';
import { translate } from '@/lib/messages';
import { percentOf } from '@/lib/progress';
import type { ReadyModUninstallPreview } from '@/modules/mods/contract';
import type { ModIndex, ModIndexEntry } from '@/modules/mods/main/mod-index';
import { modContentLimits } from '@/modules/mods/main/mod-install';
import { progressFor } from '@/modules/mods/main/mod-plan';
import type { ModRepositoryService } from '@/modules/mods/main/repo-service';
import type { OperationRegistry } from '@/modules/operations/main/operation-registry';
import { beatSaberPackageId, questInstallId } from '@/modules/quest/contract';
import { dependencySatisfied, inspectQmod, type QmodManifest } from '@/modules/quest/main/qmod';
import type { QuestConnection } from '@/modules/quest/main/quest-device-service';
import { inspectLegacyQuestPackage, questRecord, saveRecords, type QuestRecord } from '@/modules/quest/main/quest-mod-records';
import {
   isQuestModFile,
   isQuestPackagePath,
   questEarlyModsDir,
   questLateModsDir,
   questLibsDir,
   questPackagePath,
   questPackagesDir,
   questStagingDir,
   sanitizeQuestFileName
} from '@/modules/quest/main/quest-paths';
import type { TargetId } from '@/modules/targets/contract';

import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const maxQueuedQmods = 256;

export type QuestContext = {
   targetId: TargetId;
   connection: QuestConnection;
   gameVersion: string;
   index: ModIndex;
};

export type QuestDownload = (input: {
   url: string;
   destinationPath: string;
   host: string;
   signal: AbortSignal;
   onProgress: (percent: number) => void;
}) => Promise<Result<Pick<DownloadedContent, 'bytes'>, ContentProblem>>;

export type QuestModJob = {
   context: QuestContext;
   operations: OperationRegistry;
   operationId: string;
   staging: string;
   signal: AbortSignal;
   download: QuestDownload;
   repositories: Pick<ModRepositoryService, 'checkDownloadHost'>;
};

export type QueuedQmod = {
   id: string;
   name: string;
   version?: string;
   modId?: string;
} & ({ localPath: string } | { url: string; host: string; expectedHash?: ContentHash | null });

type PreparedQmod = Pick<QmodManifest, 'dependencies' | 'targets'> & {
   record: QuestRecord;
   inspection: ArchiveInspection;
   bytes: number;
};

export function toQueuedQmod(entry: ModIndexEntry): QueuedQmod {
   return {
      id: entry.packageId,
      name: entry.name,
      url: entry.downloadUrl,
      host: entry.downloadHost,
      expectedHash: entry.archiveHash,
      version: entry.version,
      modId: entry.modId
   };
}

export async function withStaging<Value>(
   stagingRoot: string | undefined,
   run: (staging: string) => Promise<Result<Value, Problem>>
): Promise<Result<Value, Problem>> {
   const staging = await Result.tryPromise({
      try: () => mkdtemp(join(stagingRoot ?? tmpdir(), 'encore-quest-')),
      catch: (cause) => createProblem('quest.install.staging-failed', { cause })
   });
   if (Result.isError(staging)) return Result.err(staging.error);

   try {
      return await run(staging.value);
   } finally {
      await removeQuietly(staging.value);
   }
}

export function prepareInstall(job: QuestModJob, queue: QueuedQmod[], records: QuestRecord[]) {
   return Result.gen(async function* () {
      const prepared = new Map<string, PreparedQmod>();
      for (const [index, item] of queue.entries()) {
         if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
         if (queue.findLast((candidate) => candidate.id === item.id) !== item) continue;
         job.operations.update(job.operationId, { progress: progressFor(index, queue.length, item.name, 0) });
         const path = yield* Result.await(
            fetchQmod(job, item, (percent) => {
               job.operations.update(job.operationId, { progress: progressFor(index, queue.length, item.name, percent) });
            })
         );
         const { manifest, inspection } = yield* Result.await(inspectQmod(path));
         if (('url' in item && item.id !== manifest.id) || (item.version && item.version !== manifest.version)) {
            return Result.err(createProblem('quest.install.package-mismatch', { name: item.name }));
         }
         const record = yield* validateQmod(job.context.gameVersion, manifest, item.modId);
         item.id = record.id;
         item.version = record.version;
         const { dependencies, targets } = manifest;
         prepared.delete(record.id);
         prepared.set(record.id, { record, inspection, dependencies, targets, bytes: inspection.archiveBytes });
         yield* enqueueDependencies(queue, job.context.index, manifest, records);
      }

      for (const { record: parent, dependencies } of prepared.values()) {
         for (const dependency of dependencies) {
            const queued = prepared.get(dependency.id);
            const installed = records.find((record) => record.id === dependency.id);
            const version = queued?.record.version ?? installed?.version;
            if (!version && !dependency.required) continue;
            if (!version || !dependencySatisfied(version, dependency.version)) return Result.err(missingDependency(parent.name, dependency));
            if (queued || !dependency.required || !installed || installed.packagePath !== questPackagePath(installed.id)) continue;

            if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
            if (prepared.size >= maxQueuedQmods) return Result.err(createProblem('quest.install.too-many-dependencies'));
            const legacy = await inspectLegacyQuestPackage(job.context.connection, installed, job.staging);
            if (!legacy) return Result.err(missingDependency(parent.name, dependency));
            const record = yield* validateQmod(job.context.gameVersion, legacy.manifest, installed.modId);
            if (!isDeepStrictEqual(record.files, installed.files)) return Result.err(missingDependency(parent.name, dependency));
            prepared.set(record.id, { record, inspection: legacy.inspection, dependencies: legacy.manifest.dependencies, targets: [], bytes: 0 });
         }
      }
      return Result.ok([...prepared.values()]);
   });
}

export function writeInstall(job: QuestModJob, prepared: PreparedQmod[], installedRecords: QuestRecord[]) {
   const { client, serial } = job.context.connection;
   let records = installedRecords;

   return Result.gen(async function* () {
      if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
      let files = 0;
      let bytes = 0;

      for (const dir of [questEarlyModsDir, questLateModsDir, questLibsDir]) yield* Result.await(client.mkdirs(serial, dir));
      yield* Result.await(client.forceStop(serial, beatSaberPackageId));

      for (const [index, entry] of prepared.entries()) {
         if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
         const { record } = entry;
         job.operations.update(job.operationId, { progress: progressFor(index, prepared.length, record.name, 0) });
         const previous = records.find((candidate) => candidate.id === record.id);
         yield* Result.await(pushQmod(job, entry, previous));
         if (previous) {
            for (const stale of previous.files.filter((file) => !record.files.includes(file) && isQuestModFile(file))) {
               if (records.some((candidate) => candidate.id !== record.id && candidate.files.includes(stale))) continue;
               yield* Result.await(client.removeFile(serial, stale));
            }
            if (previous.packagePath !== record.packagePath && isQuestPackagePath(previous.packagePath)) {
               yield* Result.await(client.removePath(serial, previous.packagePath));
            }
         }

         records = [...records.filter((candidate) => candidate.id !== record.id), record];
         yield* Result.await(saveRecords(job.context.connection, records, job.staging));

         files += entry.targets.length + entry.inspection.manifest.fileCount;
         bytes += entry.bytes;
      }

      if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
      return Result.ok({ installId: questInstallId, mods: prepared.length, files, bytes });
   });
}

export function writeUninstall(job: QuestModJob, previewed: ReadyModUninstallPreview, removed: QuestRecord[], remaining: QuestRecord[]) {
   const { client, serial } = job.context.connection;
   const recordFiles = new Set(removed.flatMap((record) => record.files));
   const retainedFiles = new Set(remaining.flatMap((record) => record.files));
   const removable = (path: string) => previewed.folders.includes(path) || (recordFiles.has(path) ? isQuestModFile(path) : isQuestPackagePath(path));
   const paths = [
      ...previewed.mods.flatMap((removal) => removal.files),
      ...previewed.external.map((external) => external.path),
      ...previewed.folders
   ].filter((path) => !retainedFiles.has(path) && removable(path));

   return Result.gen(async function* () {
      yield* Result.await(client.forceStop(serial, beatSaberPackageId));
      if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
      for (const [index, path] of paths.entries()) {
         yield* Result.await(recordFiles.has(path) ? client.removeFile(serial, path) : client.removePath(serial, path));
         job.operations.update(job.operationId, {
            progress: { phase: 'deleting', current: index + 1, total: paths.length, percent: percentOf(index + 1, paths.length), unit: 'files' }
         });
      }

      for (const folder of previewed.folders) yield* Result.await(client.mkdirs(serial, folder));
      yield* Result.await(saveRecords(job.context.connection, previewed.scope === 'all' ? [] : remaining, job.staging));

      return Result.ok({ installId: questInstallId, mods: previewed.mods.length, files: paths.length });
   });
}

export function validateQmod(gameVersion: string, manifest: QmodManifest, modId: string | null = null): Result<QuestRecord, Problem> {
   const packagePath = `${questPackagesDir}/${gameVersion}/${manifest.id}_v${manifest.version}`;
   if (!isQuestPackagePath(packagePath)) {
      return Result.err(createProblem('quest.install.unsafe-destination', { name: manifest.name, detail: packagePath }));
   }
   const unsafe = manifest.targets.find((target) => !isQuestModFile(target.path));
   if (unsafe) return Result.err(createProblem('quest.install.unsafe-destination', { name: manifest.name, detail: unsafe.path }));
   if (
      manifest.packageId !== beatSaberPackageId ||
      manifest.modloader.toLowerCase() !== 'scotland2' ||
      (!manifest.isLibrary &&
         manifest.packageVersion &&
         manifest.packageVersion !== gameVersion &&
         manifest.packageVersion !== gameVersion.split('_')[0])
   ) {
      return Result.err(createProblem('quest.install.incompatible-qmod', { name: manifest.name }));
   }
   return Result.ok(questRecord(manifest, packagePath, modId));
}

async function fetchQmod(job: QuestModJob, item: QueuedQmod, onProgress: (percent: number) => void): Promise<Result<string, Problem>> {
   if ('localPath' in item) return Result.ok(item.localPath);

   const { url, host } = item;
   if (!url || !host) return Result.err(createProblem('quest.install.missing-download', { name: item.name }));
   const named = (problem: Problem) => ({ ...problem, message: translate('quest.operations.named', { name: item.name, message: problem.message }) });

   return Result.gen(async function* () {
      yield* Result.await(job.repositories.checkDownloadHost(host).then((result) => result.mapError(named)));
      const destinationPath = join(job.staging, `${sanitizeQuestFileName(item.id)}.qmod`);
      yield* Result.await(job.download({ url, destinationPath, host, signal: job.signal, onProgress }).then((result) => result.mapError(named)));
      if (item.expectedHash) {
         yield* Result.await(verifyFileHash({ path: destinationPath, expected: item.expectedHash }).then((result) => result.mapError(named)));
      }
      return Result.ok(destinationPath);
   });
}

function enqueueDependencies(queue: QueuedQmod[], index: ModIndex, manifest: QmodManifest, records: QuestRecord[]) {
   for (const dependency of manifest.dependencies) {
      const queued = queue.findLast((item) => item.id === dependency.id);
      if (queued && (!queued.version || dependencySatisfied(queued.version, dependency.version))) continue;
      const installed = records.find((record) => record.id === dependency.id);
      if (!dependency.required || (installed && dependencySatisfied(installed.version, dependency.version))) continue;
      if (queue.length >= maxQueuedQmods) return Result.err(createProblem('quest.install.too-many-dependencies'));

      const entry = index.entries.find(
         (candidate) => candidate.packageId === dependency.id && dependencySatisfied(candidate.version, dependency.version)
      );
      if (entry) {
         queue.push(toQueuedQmod(entry));
         continue;
      }

      const url = dependency.downloadIfMissing ? resolveHttpsUrl(dependency.downloadIfMissing) : null;
      if (url && Result.isOk(url)) {
         queue.push({ id: dependency.id, name: dependency.id, url: url.value.toString(), host: url.value.hostname });
         continue;
      }
      return Result.err(missingDependency(manifest.name, dependency));
   }
   return Result.ok(undefined);
}

function missingDependency(name: string, dependency: QmodManifest['dependencies'][number]) {
   return createProblem('quest.install.dependency-unavailable', { name, dependency: dependency.id, range: dependency.version });
}

async function pushQmod(job: QuestModJob, { record, inspection, targets }: PreparedQmod, previous?: QuestRecord) {
   const { client, serial } = job.context.connection;
   const { packagePath } = record;
   const remoteStaging = `${questStagingDir}/mod-${randomUUID()}`;
   const localPackage = join(job.staging, 'package');
   const stagedPackage = `${remoteStaging}/package`;

   const published = await Result.gen(async function* () {
      if (previous?.packagePath !== packagePath && (yield* Result.await(client.fileExists(serial, packagePath)))) {
         return Result.err(createProblem('quest.install.package-mismatch', { name: record.name }));
      }
      yield* Result.await(extractZipArchive({ inspection, destinationPath: localPackage, limits: modContentLimits, signal: job.signal }));
      const files = inspection.entries.filter((entry) => entry.kind === 'file');
      for (const directory of new Set(files.map(({ path }) => posix.dirname(`${stagedPackage}/${path}`)))) {
         yield* Result.await(client.mkdirs(serial, directory));
      }
      for (const { path } of files) {
         if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
         yield* Result.await(client.push(serial, join(localPackage, path), `${stagedPackage}/${path}`));
      }

      const live = new Map<string, string>();
      for (const [index, target] of targets.entries()) {
         if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));
         const staged = `${remoteStaging}/${index}`;
         yield* Result.await(client.copyPath(serial, `${stagedPackage}/${target.name}`, staged));
         live.set(target.path, staged);
      }
      if (job.signal.aborted) return Result.err(createProblem('quest.install.cancelled'));

      for (const directory of new Set([...live.keys(), packagePath].map((path) => posix.dirname(path)))) {
         yield* Result.await(client.mkdirs(serial, directory));
      }
      for (const path of live.keys()) yield* Result.await(client.removeFile(serial, path));
      for (const [path, staged] of live) yield* Result.await(client.movePath(serial, staged, path));
      if (previous?.packagePath === packagePath) yield* Result.await(client.removePath(serial, packagePath));
      yield* Result.await(client.movePath(serial, stagedPackage, packagePath));

      return Result.ok(undefined);
   });
   await removeQuietly(localPackage);
   await client.removePath(serial, remoteStaging);
   return published;
}

export const defaultQuestDownload: QuestDownload = (input) =>
   downloadContent({
      url: input.url,
      destinationPath: input.destinationPath,
      limits: modContentLimits,
      policy: { allowedHosts: downloadHostsFor(input.host) },
      signal: input.signal,
      onProgress: (progress) => input.onProgress(progress.percent ?? 0)
   });
