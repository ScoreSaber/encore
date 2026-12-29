import { Result } from 'better-result';
import semver from 'semver';
import { z } from 'zod';

import { parseArchiveEntryPath } from '@/lib/archive/path';
import { openZipArchive } from '@/lib/archive/zip-read';
import { inspectArchiveRecords } from '@/lib/content/archive-inspection';
import { resolveContentLimits } from '@/lib/content/content-limits';
import { createProblem, type Problem } from '@/lib/errors';
import { modContentLimits } from '@/modules/mods/main/mod-install';
import { beatSaberPackageId } from '@/modules/quest/contract';
import { questEarlyModsDir, questLateModsDir, questLibsDir } from '@/modules/quest/main/quest-paths';

import { posix } from 'node:path';
import { text } from 'node:stream/consumers';

const maxManifestBytes = 1024 * 1024;

const qmodId = z
   .string()
   .min(1)
   .max(120)
   .regex(/^[\w.+-]+$/);

const qmodManifestSchema = z
   .object({
      id: qmodId,
      name: z.string().min(1),
      version: z.string().min(1),
      author: z.string().default(''),
      description: z.string().default(''),
      packageId: z.string().default(beatSaberPackageId),
      packageVersion: z.string().nullish(),
      modloader: z.string().default('QuestLoader'),
      coverImage: z.string().nullish(),
      isLibrary: z.boolean().default(false),
      modFiles: z.array(z.string()).default([]),
      lateModFiles: z.array(z.string()).default([]),
      libraryFiles: z.array(z.string()).default([]),
      fileCopies: z.array(z.object({ name: z.string(), destination: z.string() })).default([]),
      copyExtensions: z.array(z.object({ extension: z.string(), destination: z.string() })).default([]),
      dependencies: z
         .array(
            z.object({
               id: qmodId,
               version: z.string().default('*'),
               required: z.boolean().default(true),
               downloadIfMissing: z.string().nullish()
            })
         )
         .default([])
   })
   .transform(({ modFiles, lateModFiles, libraryFiles, fileCopies, ...manifest }) => {
      const into = (directory: string, names: string[]) => names.map((name) => ({ name, path: `${directory}/${posix.basename(name)}` }));
      return {
         ...manifest,
         requiredDependencies: manifest.dependencies.filter((dependency) => dependency.required).map((dependency) => dependency.id),
         fileCopies: fileCopies.flatMap(({ name, destination }) => {
            const source = parseArchiveEntryPath(name);
            return Result.isOk(source) && source.value.path === name ? [{ name, path: destination }] : [];
         }),
         targets: [...into(questEarlyModsDir, modFiles), ...into(questLateModsDir, lateModFiles), ...into(questLibsDir, libraryFiles)]
      };
   });

type ParsedQmodManifest = z.infer<typeof qmodManifestSchema>;

export type QmodManifest = Omit<ParsedQmodManifest, 'fileCopies'>;

export function parseQmodManifest(raw: string): Result<ParsedQmodManifest, Problem> {
   return Result.try({
      try: () => qmodManifestSchema.safeParse(JSON.parse(raw)),
      catch: (cause) => createProblem('quest.qmod.invalid-json', { cause })
   }).andThen((manifest) =>
      manifest.success
         ? Result.ok(manifest.data)
         : Result.err(createProblem('quest.qmod.invalid-manifest', { detail: manifest.error.issues.map((issue) => issue.path.join('.')).join(', ') }))
   );
}

export async function inspectQmod(archivePath: string) {
   const limits = resolveContentLimits(modContentLimits);
   const archive = await openZipArchive(archivePath, limits);
   if (Result.isError(archive)) return Result.err(createProblem('quest.qmod.unreadable', { detail: archive.error.message }));

   const zip = archive.value;
   return Result.gen(async function* () {
      const inspection = yield* inspectArchiveRecords(zip, limits);
      const files = new Map(inspection.entries.filter((entry) => entry.kind === 'file').map((entry) => [entry.path, entry.record]));
      const record = files.get('mod.json');
      if (!record || record.uncompressedBytes > maxManifestBytes) return Result.err(createProblem('quest.qmod.missing-manifest'));

      const stream = yield* Result.await(zip.openEntryStream(record));
      const raw = yield* Result.await(
         Result.tryPromise({
            try: () => text(stream),
            catch: (cause) => createProblem('quest.qmod.manifest-unreadable', { cause })
         })
      );
      const { fileCopies, ...manifest } = yield* parseQmodManifest(raw);
      const missing = manifest.targets.find(({ name }) => !files.has(name));
      if (missing) return Result.err(createProblem('quest.qmod.missing-file', { detail: missing.name }));

      const targets = [...manifest.targets, ...fileCopies.filter(({ name }) => files.has(name))];
      return Result.ok({ manifest: { ...manifest, targets }, inspection });
   }).finally(zip.close);
}

export function dependencySatisfied(version: string, range: string) {
   const parsed = semver.valid(version) ?? semver.coerce(version);
   return parsed !== null && semver.satisfies(parsed, range.replaceAll(',', ' '), { includePrerelease: true });
}
