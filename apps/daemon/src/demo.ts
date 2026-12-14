import { Result } from 'better-result';

import { createDemoLibrary, gameVersion, installRoot } from './demo-library';
import type { MobileCore } from './mobile-core';

import { implementTargetApi, type TargetSnapshot } from '@/lib/api';
import { createProblem } from '@/lib/errors';
import { createContentEvents } from '@/lib/events';
import { fetchJsonDocument } from '@/lib/http/json';
import { installsApi } from '@/modules/installs/api';
import { createEmptyInstallRegistrySnapshot } from '@/modules/installs/contract';
import { launchApi } from '@/modules/launch/api';
import type { LaunchState, ReadyLaunchPreview } from '@/modules/launch/contract';
import { buildLaunchArgs } from '@/modules/launch/main/launch-options';
import { mapsApi } from '@/modules/maps/api';
import { createEmptyMapCollectionSnapshot, type ReadyMapDeletePreview } from '@/modules/maps/contract';
import { searchBeatSaver, type BeatSaverCatalog } from '@/modules/maps/main/beatsaver-catalog';
import { modelsApi } from '@/modules/models/api';
import {
   createEmptyModelCollectionSnapshot,
   isCatalogModelType,
   type ReadyModelDeletePreview,
   type ModelSearchResult
} from '@/modules/models/contract';
import type { createBeatModsAssetCatalog } from '@/modules/models/main/beatmods-assets';
import { modelFolderName, toSafeModelFileName } from '@/modules/models/main/model-paths';
import { modsApi } from '@/modules/mods/api';
import {
   invalidModAction,
   unavailableModsSnapshot,
   type ModChangesRequest,
   type ModSelectionRequest,
   type ModUninstallRequest,
   type ModsSnapshot,
   type ModChangesPreview,
   type ReadyModInstallPreview,
   type ReadyModUninstallPreview
} from '@/modules/mods/contract';
import { createModCatalogService } from '@/modules/mods/main/mod-catalog';
import { buildInstallPlan, describeInstallPlan, orderModRemovals, summarizeMods } from '@/modules/mods/main/mod-plan';
import { withoutInstalledMods } from '@/modules/mods/main/mod-scan';
import { operationsApi } from '@/modules/operations/api';
import type { OperationKind, OperationSnapshot } from '@/modules/operations/contract';
import { createOperationRegistry } from '@/modules/operations/main/operation-registry';
import { playlistsApi } from '@/modules/playlists/api';
import { createEmptyPlaylistCollectionSnapshot, type PlaylistDeleteRequest, type ReadyPlaylistDeletePreview } from '@/modules/playlists/contract';
import { maxPlaylistBytes, parsePlaylistDocument } from '@/modules/playlists/main/playlist-file';
import { toSafePlaylistFileName } from '@/modules/playlists/main/playlist-paths';
import { demoTargetId, type Target } from '@/modules/targets/contract';

const target: Target = {
   id: demoTargetId,
   kind: 'remote',
   name: 'Demo PC',
   status: 'ready',
   capabilities: [
      'list-installs',
      'manage-installs',
      'manage-mods',
      'manage-maps',
      'manage-models',
      'manage-playlists',
      'launch-install',
      'run-operations'
   ]
};

function collection<Request, Snapshot>(read: (request: Request) => Snapshot) {
   const events = createContentEvents<TargetSnapshot<Snapshot>>();
   function refresh(request: Request) {
      return events.publish({ targetId: demoTargetId, snapshot: read(request) }).snapshot;
   }
   return { list: read, rescan: refresh, subscribe: events.subscribe };
}

function size(items: { sizeBytes: number }[]) {
   return items.reduce((total, item) => total + item.sizeBytes, 0);
}

export function createDemoTarget(core: MobileCore, beatSaver: BeatSaverCatalog, modelAssets: ReturnType<typeof createBeatModsAssetCatalog>) {
   const catalog = createModCatalogService({ dataPath: core.dataPath, log: core.appLog, repositories: core.repositories });
   let library: ReturnType<typeof createDemoLibrary> | undefined;
   let operations = createOperationRegistry();
   let lastLaunch: LaunchState['lastLaunch'] = null;
   const progress = createContentEvents<TargetSnapshot<OperationSnapshot>>();
   function session() {
      return (library ??= createDemoLibrary());
   }
   function complete(kind: OperationKind, title: string) {
      const op = operations.create({ kind, title });
      const snapshot = operations.complete(op.id) ?? op;
      progress.publish({ targetId: demoTargetId, snapshot });
      return Result.ok(snapshot);
   }
   const installs = collection(() => ({
      ...createEmptyInstallRegistrySnapshot(installRoot),
      installs: session().installs.map((item) => item.detail)
   }));
   const launch = collection((): LaunchState => ({ platform: 'windows', supported: true, steamFrame: false, gameRunning: false, lastLaunch }));
   const maps = collection(({ installId }: { installId: string }) => ({
      ...createEmptyMapCollectionSnapshot({ installId }, 'ready'),
      mapsPath: session().install(installId).mapsPath,
      maps: session().install(installId).maps(),
      scannedAt: new Date().toISOString()
   }));
   const models = collection(({ installId }: { installId: string }) => ({
      ...createEmptyModelCollectionSnapshot({ installId }, 'ready'),
      installPath: session().install(installId).detail.path,
      models: [...session().install(installId).models.values()],
      scannedAt: new Date().toISOString()
   }));
   const playlists = collection(({ installId }: { installId: string }) => ({
      ...createEmptyPlaylistCollectionSnapshot({ installId }, 'ready'),
      playlistsPath: session().install(installId).playlistsPath,
      playlists: session().install(installId).playlists(),
      scannedAt: new Date().toISOString()
   }));

   function updateMaps(installId: string) {
      maps.rescan({ installId });
      playlists.rescan({ installId });
   }

   function previewDelete({ installId, playlistIds, deleteMaps = false }: PlaylistDeleteRequest): ReadyPlaylistDeletePreview {
      const { playlists, playlistsPath, maps: localMaps } = session().install(installId);
      const selected = playlists().filter((list) => playlistIds.includes(list.id));
      const ids = new Set(selected.flatMap((list) => list.songs.map((song) => song.hash)));
      const maps = deleteMaps ? localMaps().filter((map) => ids.has(map.id)) : [];
      return {
         status: 'ok',
         installId,
         playlistsPath,
         names: selected.map((list) => list.title),
         playlistCount: selected.length,
         sizeBytes: size(selected),
         deleteMaps,
         mapNames: maps.map((map) => map.title),
         mapCount: maps.length,
         mapSizeBytes: size(maps)
      };
   }

   async function getMods(installId: string, refresh: boolean): Promise<ModsSnapshot> {
      const current = session();
      const { detail, scan } = current.install(installId);
      const result = await (refresh ? catalog.refresh : catalog.get)({ gameVersion, platform: 'steampc' });
      if (Result.isError(result)) return unavailableModsSnapshot({ installId }, 'catalog-unavailable', result.error.message);
      const index = result.value;
      current.setIndex(index);
      return {
         status: 'ready',
         installId,
         installPath: detail.path,
         gameVersion,
         platform: index.platform,
         source: index.source,
         updatedAt: index.updatedAt,
         sources: index.sources,
         mods: summarizeMods(index, scan),
         external: scan.external,
         bsipaInstalled: scan.bsipaInstalled
      };
   }

   function previewInstall({ installId, modIds }: ModSelectionRequest, remove: string[] = []): ReadyModInstallPreview {
      const { detail, index, scan } = session().modContext(installId);
      const plan = buildInstallPlan(index, withoutInstalledMods(scan, remove), modIds);
      return {
         status: 'ok',
         installId,
         installPath: detail.path,
         pendingPath: detail.path + '\\IPA\\Pending',
         ...describeInstallPlan(plan, scan, true)
      };
   }

   function previewUninstall({ installId, scope, modIds }: ModUninstallRequest): ReadyModUninstallPreview {
      const { detail, index, scan } = session().modContext(installId);
      const installed = [...scan.installed.keys()];
      const selected = scope === 'all' ? installed : modIds;
      const dependencies = new Map(installed.map((id) => [id, index.byModId.get(id)?.dependencies ?? []]));
      const removed = orderModRemovals(selected, dependencies);
      const mods = removed.flatMap((modId) => {
         const mod = index.byModId.get(modId);
         const version = scan.installed.get(modId)?.version;
         return mod && version ? [{ modId, name: mod.name, version, files: mod.files.map((file) => file.path) }] : [];
      });
      return {
         status: 'ok',
         installId,
         installPath: detail.path,
         scope,
         mods,
         external: [],
         folders: [],
         fileCount: mods.reduce((count, mod) => count + mod.files.length, 0),
         warnings: removed.length > selected.length ? ['removes-dependants'] : []
      };
   }

   function applyChanges({ installId, installModIds, removeModIds }: ModChangesRequest) {
      const { scan, index } = session().modContext(installId);
      for (const id of removeModIds) scan.installed.delete(id);
      for (const { entry } of buildInstallPlan(index, scan, installModIds).mods) {
         scan.installed.set(entry.modId, { modId: entry.modId, version: entry.version });
      }
      scan.bsipaInstalled = index.entries.some((entry) => entry.isBsipa && scan.installed.has(entry.modId));
      return complete(installModIds.length ? 'download' : 'delete', 'Demo · Mods');
   }

   return {
      target,
      reset() {
         library = undefined;
         lastLaunch = null;
         operations = createOperationRegistry();
      },
      implementations: [
         implementTargetApi(operationsApi, { list: () => operations.list(), cancel: (request) => operations.cancel(request) }, progress),
         implementTargetApi(
            installsApi,
            {
               list: installs.list,
               rescan: installs.rescan,
               getDetail: ({ installId }) => session().installs.find((item) => item.detail.id === installId)?.detail ?? null,
               update: ({ installId, name, color }) => {
                  const { detail } = session().install(installId);
                  if (name) detail.name = name;
                  if (color !== undefined) detail.color = color;
                  detail.updatedAt = new Date().toISOString();
                  installs.rescan(undefined);
                  return Result.ok(detail);
               },
               setPinned: ({ installId, pinned }) => {
                  session().install(installId).detail.pinned = pinned;
                  return Result.ok(installs.rescan(undefined));
               },
               reorder: ({ installIds }) => {
                  session().installs.sort((a, b) => installIds.indexOf(a.detail.id) - installIds.indexOf(b.detail.id));
                  return Result.ok(installs.rescan(undefined));
               }
            },
            installs
         ),
         implementTargetApi(
            launchApi,
            {
               getState: launch.list,
               getOptions: ({ installId }) => session().install(installId).options,
               updateOptions: ({ installId, options }) => {
                  session().install(installId).options = options;
                  return Result.ok(options);
               },
               preview: ({ installId, options }): ReadyLaunchPreview => {
                  const { name, store, version, path } = session().install(installId).detail;
                  return {
                     status: 'ok',
                     installId,
                     name,
                     store,
                     version,
                     executablePath: path + '\\Beat Saber.exe',
                     workingDirectory: path,
                     args: buildLaunchArgs({ ...options, isStoreInstall: true }),
                     options,
                     proton: null,
                     startClient: null,
                     warnings: []
                  };
               },
               start: ({ installId, options }) => {
                  lastLaunch = { installId, options, launchedAt: new Date().toISOString() };
                  launch.rescan(undefined);
                  return complete('launch-preparation', 'Demo · Beat Saber');
               }
            },
            launch
         ),
         implementTargetApi(modsApi, {
            getMods: ({ installId }) => getMods(installId, false),
            refreshMods: ({ installId }) => getMods(installId, true),
            previewInstall,
            previewUninstall,
            previewChanges: ({ installId, installModIds, removeModIds }): ModChangesPreview => {
               const uninstall = previewUninstall({ installId, scope: 'selection', modIds: removeModIds, externalIds: [] });
               const install = previewInstall(
                  { installId, modIds: installModIds },
                  uninstall.mods.map((mod) => mod.modId)
               );
               if (install.mods.some((mod) => uninstall.mods.some((removed) => removed.modId === mod.modId)))
                  return invalidModAction({ installId }, 'conflicting-changes');
               return { status: 'ok', installId, install, uninstall, warnings: [...install.warnings, ...uninstall.warnings] };
            },
            applyChanges,
            installMods: ({ installId, modIds }) => applyChanges({ installId, installModIds: modIds, removeModIds: [] }),
            uninstallMods: (request) =>
               applyChanges({ installId: request.installId, installModIds: [], removeModIds: previewUninstall(request).mods.map((mod) => mod.modId) })
         }),
         implementTargetApi(
            mapsApi,
            {
               list: maps.list,
               rescan: maps.rescan,
               getCovers: ({ installId, mapIds }) => {
                  const { tracks } = session().install(installId);
                  return {
                     covers: mapIds.flatMap((mapId) => {
                        const dataUrl = tracks.get(mapId)?.coverUrl;
                        return dataUrl ? [{ mapId, dataUrl }] : [];
                     }),
                     deferredMapIds: []
                  };
               },
               previewDelete: ({ installId, mapIds }): ReadyMapDeletePreview => {
                  const { mapsPath, maps } = session().install(installId);
                  const selected = maps().filter((map) => mapIds.includes(map.id));
                  return {
                     status: 'ok',
                     installId,
                     mapsPath,
                     names: selected.map((map) => map.title),
                     mapCount: selected.length,
                     sizeBytes: size(selected),
                     fileCount: 0
                  };
               },
               startDelete: ({ installId, mapIds }) => {
                  const { tracks } = session().install(installId);
                  for (const id of mapIds) tracks.delete(id);
                  updateMaps(installId);
                  return complete('delete', 'Demo · Maps');
               },
               search: (request) => {
                  const { tracks } = session().install(request.installId);
                  return searchBeatSaver(beatSaver, request, async () => new Set(tracks.keys()));
               },
               startDownload: async ({ installId, source }) => {
                  const current = session();
                  const found = await beatSaver.getByKey(source.key);
                  if (current !== library || Result.isError(found)) return Result.err(createProblem('maps.source-unavailable'));
                  const { summary } = found.value;
                  current.install(installId).tracks.set(summary.hash, summary);
                  updateMaps(installId);
                  return complete('download', 'Demo · Maps');
               }
            },
            maps
         ),
         implementTargetApi(
            modelsApi,
            {
               list: models.list,
               rescan: models.rescan,
               previewDelete: ({ installId, modelIds }): ReadyModelDeletePreview => {
                  const selected = [...session().install(installId).models.values()].filter((model) => modelIds.includes(model.id));
                  return {
                     status: 'ok',
                     installId,
                     names: selected.map((model) => model.name),
                     modelCount: selected.length,
                     sizeBytes: size(selected),
                     folders: []
                  };
               },
               startDelete: ({ installId, modelIds }) => {
                  const { models: installed } = session().install(installId);
                  for (const id of modelIds) installed.delete(id);
                  models.rescan({ installId });
                  return complete('delete', 'Demo · Models');
               },
               search: async ({ installId, type, query, page = 0 }): Promise<ModelSearchResult> => {
                  if (!isCatalogModelType(type)) return { status: 'failed', issue: 'unsupported-type' };
                  const { models, modelResults } = session().install(installId);
                  const found = await modelAssets.search({ type, query, page });
                  if (Result.isError(found)) return { status: 'failed', ...found.error };
                  modelResults.clear();
                  for (const model of found.value.models) modelResults.set(model.id, model);
                  return {
                     status: 'ok',
                     type,
                     query,
                     page,
                     hasMore: found.value.hasMore,
                     models: found.value.models.map((model) => ({ ...model, installed: models.has(model.id) }))
                  };
               },
               startDownload: ({ installId, source }) => {
                  const { detail, models: installed, modelResults } = session().install(installId);
                  const model = modelResults.get(source.id);
                  if (!model) return Result.err(createProblem('models.source-unavailable'));
                  const { id, name, type, author, hash, thumbnailUrl } = model;
                  const fileName = toSafeModelFileName(name, type, id);
                  installed.set(id, {
                     id,
                     name,
                     type,
                     author,
                     hash,
                     thumbnailUrl,
                     fileName,
                     path: [detail.path, modelFolderName(type), fileName].join('\\'),
                     source: 'modelsaber',
                     sizeBytes: 0,
                     updatedAt: new Date().toISOString(),
                     isDuplicate: false
                  });
                  models.rescan({ installId });
                  return complete('download', 'Demo · Models');
               }
            },
            models
         ),
         implementTargetApi(
            playlistsApi,
            {
               list: playlists.list,
               rescan: playlists.rescan,
               getDetail: ({ installId, playlistId }) =>
                  session()
                     .install(installId)
                     .playlists()
                     .find((list) => list.id === playlistId) ?? null,
               previewDelete,
               startDelete: ({ installId, playlistIds, deleteMaps }) => {
                  const { lists, tracks } = session().install(installId);
                  for (const id of playlistIds) {
                     if (deleteMaps) {
                        for (const song of lists.get(id)?.songs ?? []) {
                           if (song.hash) tracks.delete(song.hash);
                        }
                     }
                     lists.delete(id);
                  }
                  updateMaps(installId);
                  return complete('delete', 'Demo · Playlists');
               },
               startDownload: async ({ installId, url }) => {
                  const current = session();
                  const found = await fetchJsonDocument({ url, maxBytes: maxPlaylistBytes });
                  if (current !== library || Result.isError(found) || found.value.status !== 'ok')
                     return Result.err(createProblem('playlists.source-unavailable'));
                  const raw = JSON.stringify(found.value.value);
                  const parsed = parsePlaylistDocument(raw, 'playlist.bplist');
                  if (Result.isError(parsed)) return Result.err(parsed.error);
                  const { lists, playlistsPath } = current.install(installId);
                  const fileName = toSafePlaylistFileName(parsed.value.title, 'playlist');
                  lists.set(fileName, {
                     ...parsed.value,
                     id: fileName,
                     fileName,
                     path: playlistsPath + '\\' + fileName,
                     songCount: parsed.value.songs.length,
                     missingCount: 0,
                     sizeBytes: Buffer.byteLength(raw),
                     updatedAt: new Date().toISOString()
                  });
                  playlists.rescan({ installId });
                  return complete('download', 'Demo · Playlists');
               },
               startInstallMissing: async ({ installId, playlistId }) => {
                  const current = session();
                  const { lists, tracks } = current.install(installId);
                  const missing = lists.get(playlistId)?.songs.flatMap((song) => (song.hash && !tracks.has(song.hash) ? [song.hash] : [])) ?? [];
                  const found = await beatSaver.getByHashes(missing);
                  if (current !== library || Result.isError(found) || !found.value.size) return Result.err(createProblem('maps.source-unavailable'));
                  for (const [hash, record] of found.value) tracks.set(hash, record.summary);
                  updateMaps(installId);
                  return complete('download', 'Demo · Playlists');
               }
            },
            playlists
         )
      ]
   };
}
