import { Result } from 'better-result';
import { z } from 'zod';

import { createProblem } from '@/lib/errors';
import { questModSourceId, questModSourceName, type ExternalMod, type ModSummary } from '@/modules/mods/contract';
import { modIndexKey, type ModIndex } from '@/modules/mods/main/mod-index';
import { modContentLimits } from '@/modules/mods/main/mod-install';
import type { InstalledMod, ModScan } from '@/modules/mods/main/mod-scan';
import { beatSaberPackageId } from '@/modules/quest/contract';
import { dependencySatisfied, inspectQmod, parseQmodManifest, type QmodManifest } from '@/modules/quest/main/qmod';
import type { QuestConnection } from '@/modules/quest/main/quest-device-service';
import { isQuestPackagePath, questPackagesDir, questPackagePath, questRecordsPath } from '@/modules/quest/main/quest-paths';

import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const maxMbfPackages = 256;

const questRecordSchema = z.object({
   id: z.string(),
   name: z.string(),
   version: z.string(),
   modId: z.string().nullable().default(null),
   requiredDependencies: z.array(z.string()).optional(),
   files: z.array(z.string()),
   packagePath: z.string()
});

export type QuestRecord = z.infer<typeof questRecordSchema>;

export type QuestScan = ModScan & { records: QuestRecord[]; missing: Set<string>; libraries: ModSummary[] };

export function installedRecords(scan: QuestScan) {
   return scan.records.filter((record) => !scan.missing.has(record.id));
}

export function questRecord(manifest: QmodManifest, packagePath: string, modId: string | null): QuestRecord {
   return {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      modId,
      requiredDependencies: manifest.requiredDependencies,
      files: manifest.targets.map((target) => target.path),
      packagePath
   };
}

export async function inspectLegacyQuestPackage({ client, serial }: QuestConnection, record: QuestRecord, staging: string) {
   if (record.packagePath !== questPackagePath(record.id)) return undefined;
   const stats = await client.directoryStats(serial, record.packagePath);
   if (Result.isError(stats) || stats.value.files !== 1 || stats.value.bytes > modContentLimits.maxArchiveBytes) return undefined;

   const path = join(staging, randomUUID());
   const pulled = await client.pull(serial, record.packagePath, path);
   if (Result.isError(pulled)) return undefined;

   const inspected = await inspectQmod(path);
   if (Result.isError(inspected)) return undefined;
   const { manifest } = inspected.value;
   if (manifest.id !== record.id || manifest.version !== record.version) return undefined;
   return inspected.value;
}

export function readQuestMods(connection: QuestConnection, gameVersion: string) {
   return Result.gen(async function* () {
      const { client, serial } = connection;
      const saved = yield* Result.await(readRecords(connection));
      const legacy = saved.filter((record) => record.packagePath === questPackagePath(record.id));
      const packages = new Map(legacy.map((record) => [record.id, record]));
      const manifests = new Map<string, QmodManifest>();
      const versionRoot = `${questPackagesDir}/${gameVersion}`;
      const listing = yield* Result.await(client.listFiles(serial, versionRoot));
      for (const name of listing.slice(0, maxMbfPackages)) {
         const packagePath = `${versionRoot}/${name}`;
         if (!isQuestPackagePath(packagePath)) continue;
         const raw = await client.readTextFile(serial, `${packagePath}/mod.json`);
         if (Result.isError(raw)) continue;
         const parsed = parseQmodManifest(raw.value);
         if (Result.isError(parsed)) continue;
         const { fileCopies, ...manifest } = parsed.value;
         if (manifest.packageId !== beatSaberPackageId || manifest.modloader.toLowerCase() !== 'scotland2' || manifests.has(manifest.id)) continue;
         const copySources = yield* Result.all(
            await Promise.all(fileCopies.map(({ name }) => client.fileExists(serial, `${packagePath}/${name}`, 'file')))
         );
         const targets = [...manifest.targets, ...fileCopies.filter((_copy, index) => copySources[index])];
         const previous = saved.find(
            (record) => record.id === manifest.id && record.packagePath === packagePath && record.version === manifest.version
         );
         packages.set(manifest.id, questRecord({ ...manifest, targets }, packagePath, previous?.modId ?? null));
         manifests.set(manifest.id, manifest);
      }

      const records = [...packages.values()];
      const missing = new Set<string>();
      for (const record of records) {
         const paths = manifests.has(record.id) ? record.files : [record.packagePath, ...record.files];
         const exists = yield* Result.all(await Promise.all(paths.map((path) => client.fileExists(serial, path))));
         if (exists.includes(false)) missing.add(record.id);
      }

      let previousSize;
      do {
         previousSize = missing.size;
         for (const manifest of manifests.values()) {
            for (const dependency of manifest.dependencies) {
               const installed = missing.has(dependency.id) ? undefined : manifests.get(dependency.id);
               if (installed ? !dependencySatisfied(installed.version, dependency.version) : dependency.required) {
                  missing.add(manifest.id);
                  break;
               }
            }
         }
      } while (previousSize !== missing.size);

      const external: ExternalMod[] = [];
      const knownPackages = new Set(records.map((record) => basename(record.packagePath)));
      const listed = yield* Result.await(client.listFiles(serial, questPackagesDir));
      for (const name of listed) {
         if (!name.toLowerCase().endsWith('.qmod') || knownPackages.has(name)) continue;
         external.push({ id: `qmod:${name}`, name, path: `${questPackagesDir}/${name}`, sizeBytes: 0, details: null });
      }

      return Result.ok({ records, missing, external });
   });
}

export function describeScan(
   index: ModIndex,
   modloaderInstalled: boolean,
   records: QuestRecord[],
   missing: Set<string>,
   external: ExternalMod[]
): QuestScan {
   const installed = new Map<string, InstalledMod>();
   const libraries: ModSummary[] = [];
   const visibleExternal = [...external];
   for (const record of records.filter((entry) => !missing.has(entry.id))) {
      const entry =
         index.entries.find((candidate) => candidate.modId === record.modId) ?? index.entries.find((candidate) => candidate.packageId === record.id);
      if (entry) {
         installed.set(entry.modId, { modId: entry.modId, version: record.version });
         continue;
      }

      const listedKey = modIndexKey(questModSourceId, record.id);
      const modId = record.modId ?? listedKey;
      if (index.entries.some((candidate) => candidate.dependencies.includes(listedKey))) {
         installed.set(modId, { modId, version: record.version });
         libraries.push(toLibrarySummary(modId, record));
      } else {
         visibleExternal.push({
            id: `record:${record.id}`,
            name: record.name,
            path: record.packagePath,
            sizeBytes: 0,
            details: { name: record.name, version: record.version, author: null, gameVersion: null, description: null, links: [] }
         });
      }
   }

   return { installed, external: visibleExternal, bsipaInstalled: modloaderInstalled, records, missing, libraries };
}

function toLibrarySummary(modId: string, record: QuestRecord): ModSummary {
   return {
      modId,
      sourceId: questModSourceId,
      sourceName: questModSourceName,
      sourceKind: 'official',
      name: record.name,
      summary: '',
      description: '',
      iconUrl: null,
      links: [],
      category: 'library',
      author: '',
      state: 'installed',
      latestVersion: record.version,
      installedVersion: record.version,
      sizeBytes: null,
      isBsipa: false,
      isRequired: true,
      dependencyIds: [],
      claimedIdentity: null
   };
}

export function recordModId(record: QuestRecord, scan: QuestScan) {
   return (
      [...scan.installed.values()].find((entry) => entry.modId === record.modId || entry.modId.endsWith(`:${record.id}`))?.modId ??
      record.modId ??
      modIndexKey(questModSourceId, record.id)
   );
}

export function saveRecords(connection: QuestConnection, records: QuestRecord[], staging: string) {
   const localPath = join(staging, basename(questRecordsPath));

   return Result.gen(async function* () {
      yield* Result.await(
         Result.tryPromise({
            try: () => writeFile(localPath, JSON.stringify(records, null, 2), 'utf8'),
            catch: (cause) => createProblem('quest.install.records-failed', { cause })
         })
      );
      return connection.client.push(connection.serial, localPath, questRecordsPath);
   });
}

function readRecords({ client, serial }: QuestConnection) {
   return Result.gen(async function* () {
      if (!(yield* Result.await(client.fileExists(serial, questRecordsPath)))) return Result.ok<QuestRecord[]>([]);
      const raw = yield* Result.await(client.readTextFile(serial, questRecordsPath));
      const parsed = Result.try(() => questRecordSchema.array().parse(JSON.parse(raw)));
      if (Result.isOk(parsed)) return parsed;
      yield* Result.await(client.movePath(serial, questRecordsPath, `${questRecordsPath}.corrupt-${Date.now()}`));
      return Result.ok<QuestRecord[]>([]);
   });
}
