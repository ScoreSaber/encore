import { Result } from 'better-result';
import { z } from 'zod';

import { createPersistentCache, readRecent, setRecent } from '@/lib/content/content-cache';
import { officialModSourceId, officialModSourceName, type ModCatalogSource, type ModPlatform, type ModSourceStatus } from '@/modules/mods/contract';
import {
   beatModsEntrySchema,
   createBeatModsApi,
   supportsGameVersion,
   type BeatModsApi,
   type BeatModsEntry,
   type BeatModsProblem
} from '@/modules/mods/main/beatmods-api';
import {
   composeModIndex,
   modIndexKey,
   toModIndexEntries,
   type ModIndex,
   type ModIndexEntry,
   type RepositoryModEntries
} from '@/modules/mods/main/mod-index';
import type { ModRepositoryService } from '@/modules/mods/main/repo-service';
import type { AppLogWriter } from '@/modules/support/main/app-log';

const ttlMs = 10 * 60 * 1000;
const maxHashLookups = 80;
const maxCachedCatalogs = 4;
const maxCachedHashLookups = maxHashLookups * 2;
const catalogCacheValueSchema = z.object({ entries: z.array(beatModsEntrySchema), fetchedAt: z.int().nonnegative() });
type CachedCatalog = z.infer<typeof catalogCacheValueSchema>;

type ModCatalogRequest = {
   gameVersion: string;
   platform: ModPlatform;
};

type ModCatalogOptions = {
   dataPath: string;
   log: AppLogWriter;
   api?: BeatModsApi;
   repositories: Pick<ModRepositoryService, 'listEntries' | 'isBeatModsEnabled'>;
};

type ModHashMatch = {
   modId: string;
   version: string;
};

export type ModCatalogService = ReturnType<typeof createModCatalogService>;

export function createModCatalogService(options: ModCatalogOptions) {
   const api = options.api ?? createBeatModsApi();
   const catalogs = new Map<string, CachedCatalog>();
   const refreshes = new Map<string, Promise<Result<CachedCatalog, BeatModsProblem>>>();
   const hashLookups = new Map<string, ModHashMatch | null>();
   const hashInFlight = new Map<string, Promise<ModHashMatch | null>>();
   const persisted = createPersistentCache({
      dataPath: options.dataPath,
      log: options.log,
      name: 'mods-catalog',
      valueSchema: catalogCacheValueSchema,
      maxEntries: maxCachedCatalogs
   });
   let lookupBudget = maxHashLookups;
   let budgetResetAt = Date.now() + ttlMs;

   async function get(request: ModCatalogRequest): Promise<Result<ModIndex, BeatModsProblem>> {
      if (!(await options.repositories.isBeatModsEnabled())) return build(request, [], [], 'remote', Date.now());

      const key = `${request.platform}::${request.gameVersion}`;
      let cached = readRecent(catalogs, key);
      if (!cached) {
         const stored = await persisted.get(key);
         if (!stored?.entries.every(({ version }) => supportsGameVersion(version, request.gameVersion))) return refresh(request, false);

         cached = stored;
         setRecent(catalogs, key, stored, maxCachedCatalogs);
      }

      if (Date.now() - cached.fetchedAt >= ttlMs) void refreshBeatMods(request);
      return compose(request, cached.entries, 'cache', cached.fetchedAt);
   }

   async function refresh(request: ModCatalogRequest, refreshOfficial = true): Promise<Result<ModIndex, BeatModsProblem>> {
      if (!(await options.repositories.isBeatModsEnabled())) {
         return build(request, [], [], 'remote', Date.now(), await options.repositories.listEntries(request, { refreshOfficial }));
      }

      const [listed, repositories] = await Promise.all([refreshBeatMods(request), options.repositories.listEntries(request, { refreshOfficial })]);
      if (Result.isError(listed)) return Result.err(listed.error);

      return compose(request, listed.value.entries, 'remote', listed.value.fetchedAt, repositories);
   }

   function refreshBeatMods(request: ModCatalogRequest): Promise<Result<CachedCatalog, BeatModsProblem>> {
      const key = `${request.platform}::${request.gameVersion}`;
      const pending = refreshes.get(key);
      if (pending) return pending;

      const started = runRefresh(request, key).finally(() => {
         refreshes.delete(key);
      });
      refreshes.set(key, started);

      return started;
   }

   async function runRefresh(request: ModCatalogRequest, key: string): Promise<Result<CachedCatalog, BeatModsProblem>> {
      const listed = await api.listMods(request);
      if (Result.isError(listed)) return Result.err(listed.error);

      const fetchedAt = Date.now();
      const cached = { entries: listed.value, fetchedAt };
      setRecent(catalogs, key, cached, maxCachedCatalogs);
      await persisted.set(key, cached);
      lookupBudget = maxHashLookups;
      budgetResetAt = fetchedAt + ttlMs;

      return Result.ok(cached);
   }

   async function compose(
      request: ModCatalogRequest,
      entries: BeatModsEntry[],
      source: ModCatalogSource,
      fetchedAt: number,
      repositories?: RepositoryModEntries
   ): Promise<Result<ModIndex, BeatModsProblem>> {
      const official = toModIndexEntries(entries);

      return build(
         request,
         official,
         [{ id: officialModSourceId, name: officialModSourceName, kind: 'official', state: 'ready', modCount: official.length }],
         source,
         fetchedAt,
         repositories
      );
   }

   async function build(
      request: ModCatalogRequest,
      official: ModIndexEntry[],
      officialSources: ModSourceStatus[],
      source: ModCatalogSource,
      fetchedAt: number,
      repositories?: RepositoryModEntries
   ): Promise<Result<ModIndex, BeatModsProblem>> {
      return Result.ok(
         composeModIndex(
            { ...request, source, fetchedAt },
            { sources: officialSources, entries: official },
            repositories ?? (await options.repositories.listEntries(request))
         )
      );
   }

   async function lookupHash(hash: string) {
      const key = hash.toLowerCase();
      const cached = readRecent(hashLookups, key);
      if (cached !== undefined) {
         return cached;
      }

      const pending = hashInFlight.get(key);
      if (pending) return pending;

      const currentTime = Date.now();
      if (currentTime >= budgetResetAt) {
         lookupBudget = maxHashLookups;
         budgetResetAt = currentTime + ttlMs;
      }

      if (lookupBudget <= 0 || !(await options.repositories.isBeatModsEnabled())) return null;
      lookupBudget -= 1;

      const started = (async () => {
         const looked = await api.lookupHash(key);
         const version = Result.isOk(looked) ? looked.value : null;
         const match = version ? { modId: modIndexKey(officialModSourceId, String(version.projectId)), version: version.semver } : null;
         setRecent(hashLookups, key, match, maxCachedHashLookups);
         return match;
      })().finally(() => {
         if (hashInFlight.get(key) === started) hashInFlight.delete(key);
      });
      hashInFlight.set(key, started);

      return started;
   }

   return { get, refresh, lookupHash };
}
