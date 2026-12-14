import { Result } from 'better-result';

import type { QuestDaemon } from './daemon';
import { createDemoTarget } from './demo';
import type { MobileCore } from './mobile-core';

import { IpcInvokeError, ipcTransportValueSchema, type IpcTransportValue } from '@/ipc/core';
import { createIpcRouter, defineIpcHandlers, type IpcBroadcast } from '@/ipc/host';
import type { NativeFileChoice, NativeFileOpenResult, NativeFileSaveResult } from '@/ipc/mobile-bridge';
import { createPendingIpcEvent } from '@/ipc/pending-event';
import { implementApi } from '@/lib/api';
import { causeMessage, createProblem, type Problem } from '@/lib/errors';
import { evaluateHttpsUrl } from '@/lib/security/external-url';
import { createLatestGuard, createSerialQueue } from '@/lib/state/machine';
import type { AppInfo } from '@/modules/app/contract';
import { appIpc } from '@/modules/app/ipc';
import { installsApi } from '@/modules/installs/api';
import type { InstallDetailRequest } from '@/modules/installs/contract';
import { launchApi } from '@/modules/launch/api';
import { mapSyncApi } from '@/modules/maps/api';
import { mapLinkSchemes, parseMapLink, type MapLinkEvent } from '@/modules/maps/contract';
import { mapsIpc } from '@/modules/maps/ipc';
import { createBeatSaverCatalog } from '@/modules/maps/main/beatsaver-catalog';
import { createMapSyncService } from '@/modules/maps/main/map-sync';
import { fetchScoreSaberMapUrl } from '@/modules/maps/main/scoresaber/scoresaber-catalog';
import { modelLinkScheme, parseModelLink, type ModelLinkEvent } from '@/modules/models/contract';
import { modelsIpc } from '@/modules/models/ipc';
import { createBeatModsAssetCatalog } from '@/modules/models/main/beatmods-assets';
import type { TargetModRequest } from '@/modules/mods/api';
import {
   invalidModAction,
   modRepositoryLinkAction,
   parseModRepositoryLink,
   type ModImportChoice,
   type ModRepositoryLinkEvent
} from '@/modules/mods/contract';
import { modsIpc } from '@/modules/mods/ipc';
import { createGitHubFundingService } from '@/modules/mods/main/github-funding';
import { importModUpload, uploadModToTarget } from '@/modules/mods/main/mod-upload';
import { operationsApi } from '@/modules/operations/api';
import { createOperationRegistry } from '@/modules/operations/main/operation-registry';
import { parsePlaylistLink, playlistLinkScheme, type PlaylistLinkEvent } from '@/modules/playlists/contract';
import { playlistsIpc } from '@/modules/playlists/ipc';
import { questIpc, questLocalIpc } from '@/modules/quest/ipc';
import { createQuestHeadsets } from '@/modules/quest/main/quest-headsets';
import { createQuestOwnerAuth } from '@/modules/quest/main/quest-owner-auth';
import { receiverIpc } from '@/modules/receiver/ipc';
import type { ReceiverServerController } from '@/modules/receiver/main/receiver-server';
import { createReceiverIpcModule } from '@/modules/receiver/main/register-ipc';
import { createRemoteReceiverClient } from '@/modules/receiver/main/remote-receiver-client';
import { createRemoteTargetStore } from '@/modules/receiver/main/remote-receiver-store';
import { settingsIpc } from '@/modules/settings/ipc';
import { encoreProtocol, type LaunchLinkEvent } from '@/modules/shortcuts/contract';
import { shortcutsIpc } from '@/modules/shortcuts/ipc';
import { resolveLaunchLink } from '@/modules/shortcuts/main/launch-link-intake';
import { supportLinkUrls } from '@/modules/support/contract';
import { supportIpc } from '@/modules/support/ipc';
import { createSupportLogService, textLogFileName } from '@/modules/support/main/support-logs';
import { createSupportService } from '@/modules/support/main/support-service';
import { isQuestTargetId } from '@/modules/targets/contract';
import { createTargetsIpcModule } from '@/modules/targets/main/register-ipc';
import { createTargetRegistry, type TargetRegistry } from '@/modules/targets/main/target-registry';

import { rm, rmdir } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';

type NativeActions = {
   chooseFile: (extensions: string[]) => Promise<Result<NativeFileChoice, Problem>>;
   saveTextFile: (fileName: string, text: string) => Promise<Result<NativeFileSaveResult, Problem>>;
   openTextFile: (fileName: string, text: string) => Promise<Result<NativeFileOpenResult, Problem>>;
   copyText: (text: string) => Promise<Result<void, Problem>>;
   openLink: (url: string) => Promise<Result<{ status: 'opened' | 'blocked' }, Problem>>;
};

type EventListener = (channel: string, payload: IpcTransportValue) => void;
type HostState = 'starting' | 'ready' | 'disposed';

export type EncoreIpcHost = ReturnType<typeof createEncoreIpcHost>;
export type MobileQuest = QuestDaemon & { receiver?: ReceiverServerController };
export type MobileRole = 'phone' | 'headset';

export function createEncoreIpcHost(options: {
   core: MobileCore;
   quest: MobileQuest;
   platform: NodeJS.Platform;
   role: MobileRole;
   native: NativeActions;
}) {
   const { core, quest, native } = options;
   const { dataPath, appVersion, appLog } = core;
   const listeners = new Set<EventListener>();
   let state: HostState = 'starting';
   const isDisposed = () => state === 'disposed';
   const broadcast: IpcBroadcast = (definition, ...args) => {
      if (isDisposed()) return;
      const payload = ipcTransportValueSchema.parse(args[0]);
      for (const listener of listeners) listener(definition.channel, payload);
   };

   const remote = createRemoteReceiverClient({
      store: createRemoteTargetStore({ settingsStore: core.settingsStore, secretStore: core.secretStore })
   });
   const headsets =
      options.role === 'phone'
         ? createQuestHeadsets({
              dataPath,
              local: quest.questTarget,
              remote,
              reconnect: quest.reconnect,
              disableWireless: quest.devices.disableWireless
           })
         : undefined;
   const beatSaver = createBeatSaverCatalog();
   const modelAssets = createBeatModsAssetCatalog();
   const targets = createTargetRegistry({
      remote,
      quest: quest.questTarget,
      headsets,
      demo: options.role === 'phone' ? createDemoTarget(core, beatSaver, modelAssets) : undefined
   });
   const operations = createOperationRegistry();
   targets.serve(implementApi(operationsApi, operations, { subscribe: operations.subscribe }));
   const mapSync = createMapSyncService({
      registry: targets,
      operations,
      stagingRoot: join(dataPath, 'map-sync'),
      ancestorRoot: join(dataPath, 'profile-sync')
   });
   targets.serve(implementApi(mapSyncApi, mapSync));
   const owner = createQuestOwnerAuth(core.secretStore);
   const repositories = core.repositories;
   const funding = createGitHubFundingService();
   const appInfo: AppInfo = {
      name: 'Encore',
      version: appVersion,
      release: { channel: 'alpha', version: appVersion, label: `alpha ${appVersion}`, source: 'release' },
      packaging: { packaged: true, format: 'unknown', selfUpdates: false, protocols: [], fileAssociations: [] },
      platform: options.platform,
      arch: process.arch,
      electron: '',
      chrome: '',
      node: process.versions.node
   };
   void appLog.info(`Encore mobile host started (${appVersion}, ${options.platform}/${process.arch})`);
   const support = createSupportService({
      logs: createSupportLogService({
         logsPath: join(dataPath, 'logs'),
         homePath: dataPath,
         registry: { get: async () => null, list: async () => ({ installs: [] }) }
      }),
      callTarget: targets.callTarget,
      homePath: dataPath,
      getAppInfo: () => appInfo
   });
   const mapLinks = createPendingIpcEvent<MapLinkEvent>((event) => broadcast(mapsIpc.onLinkOpened, event));
   const modelLinks = createPendingIpcEvent<ModelLinkEvent>((event) => broadcast(modelsIpc.onLinkOpened, event));
   const playlistLinks = createPendingIpcEvent<PlaylistLinkEvent>((event) => broadcast(playlistsIpc.onLinkOpened, event));
   const repositoryLinks = createPendingIpcEvent<ModRepositoryLinkEvent>((event) => broadcast(modsIpc.onRepositoryLinkOpened, event));
   const launchLinks = createPendingIpcEvent<LaunchLinkEvent>((event) => broadcast(shortcutsIpc.onLinkOpened, event));
   const mapLinkQueue = createSerialQueue();
   const modelLinkQueue = createSerialQueue();
   const launchLinkGuard = createLatestGuard();
   const getInstall = async ({ targetId, installId }: InstallDetailRequest) => {
      const result = await targets.callTarget(installsApi, 'getDetail', targetId, { installId });
      return result.status === 'ok' ? result.value : null;
   };
   const getLaunchEnvironment = async ({ targetId, installId }: InstallDetailRequest) => {
      const result = await targets.callTarget(launchApi, 'getOptions', targetId, { installId });
      return result.status === 'ok' ? result.value.environment : {};
   };

   const router = createIpcRouter([
      createTargetsIpcModule(targets, broadcast),
      quest.receiver
         ? createReceiverIpcModule(quest.receiver, remote, broadcast)
         : defineIpcHandlers(
              receiverIpc,
              {
                 getState: () => ({
                    enabled: false,
                    status: 'disabled',
                    addresses: [],
                    interfaces: [],
                    pairing: null,
                    identity: null,
                    secureStorage: core.secretStore.getAvailability(),
                    connectedDevices: []
                 }),
                 pairRemote: (request) => remote.pair(request),
                 forgetRemote: (request) => remote.forget(request.targetId)
              },
              'partial'
           ),
      defineIpcHandlers(
         appIpc,
         {
            getInfo: () => appInfo,
            hasTray: () => false,
            copyText: async ({ text }) => {
               const copied = await native.copyText(text);
               if (Result.isError(copied)) return Promise.reject(new IpcInvokeError(copied.error));
            },
            openLink: async ({ url }) => {
               const decision = evaluateHttpsUrl(url);
               if (!decision.allowed) return { status: 'blocked' };
               const opened = await native.openLink(decision.url);
               return Result.isOk(opened) ? opened.value : { status: 'blocked' };
            }
         },
         'partial'
      ),
      defineIpcHandlers(
         settingsIpc,
         {
            getSnapshot: () => core.settingsStore.getSnapshot(),
            getProtonState: async () => ({
               supported: false,
               path: (await core.settingsStore.getSnapshot()).library.protonPath,
               validation: null,
               detectedPath: null,
               nixOs: false,
               flatpak: false
            }),
            updateApp: (request) => core.settingsStore.updateAppSettings(request),
            updateLibrary: (request) => core.settingsStore.updateLibrarySettings(request)
         },
         'partial'
      ),
      defineIpcHandlers(modsIpc, {
         getFunding: (request) => funding.get(request),
         getRepositories: () => repositories.getSnapshot(),
         refreshRepositories: () => repositories.refresh(),
         previewRepository: (request) => repositories.preview(request),
         addRepository: (request) => repositories.add(request),
         setRepositoryEnabled: (request) => repositories.setEnabled(request),
         setModSourceResolution: (request) => repositories.setSourceResolution(request),
         removeRepository: (request) => repositories.remove(request),
         takePendingRepositoryLink: () => repositoryLinks.take(),
         chooseImportSource: (request) => chooseModImport(request, native, targets),
         import: (request) => importModUpload(targets, request)
      }),
      defineIpcHandlers(
         mapsIpc,
         {
            getMapLinkState: () => ({ schemes: [...mapLinkSchemes], registered: true, canUnregister: false }),
            takePendingLink: () => mapLinks.take(),
            getMetadata: async ({ hash }) => {
               const [maps, score] = await Promise.all([beatSaver.getByHashes([hash]), fetchScoreSaberMapUrl(hash)]);
               return {
                  beatSaver: Result.isOk(maps) ? (maps.value.get(hash)?.listing ?? null) : null,
                  scoreSaberUrl: Result.isOk(score) ? score.value : null
               };
            }
         },
         'partial'
      ),
      defineIpcHandlers(
         modelsIpc,
         {
            getModelLinkState: () => ({ scheme: modelLinkScheme, registered: true, canUnregister: false }),
            takePendingLink: () => modelLinks.take()
         },
         'partial'
      ),
      defineIpcHandlers(
         playlistsIpc,
         {
            getPlaylistLinkState: () => ({ scheme: playlistLinkScheme, registered: true, canUnregister: false }),
            takePendingLink: () => playlistLinks.take()
         },
         'partial'
      ),
      defineIpcHandlers(
         shortcutsIpc,
         {
            getState: () => ({ platform: 'other', kinds: [], protocol: { scheme: encoreProtocol, registered: true, canUnregister: false } }),
            takePendingLink: () => launchLinks.take()
         },
         'partial'
      ),
      defineIpcHandlers(
         supportIpc,
         {
            getLogs: (request) => support.getLogs(request),
            readLog: (request) => support.readLog(request),
            previewDiagnostics: (request) => support.buildDiagnostics(request),
            openLink: async ({ id }) => {
               const opened = await native.openLink(supportLinkUrls[id]);
               return Result.isOk(opened) ? { id, status: opened.value.status } : { id, status: 'blocked', reason: 'open-failed' };
            },
            openLog: async (request) => {
               const excerpt = await support.readLog(request);
               if (excerpt.status !== 'ready') return { status: 'failed', detail: excerpt.issue };
               const opened = await native.openTextFile(textLogFileName(request.fileId), excerpt.text);
               return Result.isOk(opened) ? opened.value : { status: 'failed', detail: opened.error.message };
            },
            copyLog: async (request) => {
               const excerpt = await support.readLog(request);
               if (excerpt.status !== 'ready') return { status: 'failed', detail: excerpt.issue };
               const copied = await native.copyText(excerpt.text);
               return Result.isOk(copied) ? { status: 'copied' } : { status: 'failed', detail: copied.error.message };
            },
            saveLog: async (request) => {
               const excerpt = await support.readLog(request);
               if (excerpt.status !== 'ready') return { status: 'failed', detail: excerpt.issue };
               const saved = await native.saveTextFile(textLogFileName(request.fileId), excerpt.text);
               return Result.isOk(saved) ? saved.value : { status: 'failed', detail: saved.error.message };
            },
            exportDiagnostics: async (request) => {
               if (request.destination === 'clipboard') {
                  const copied = await native.copyText(request.text);
                  return Result.isOk(copied) ? { status: 'copied' } : { status: 'failed', detail: copied.error.message };
               }
               const saved = await native.saveTextFile(posix.basename(request.fileName), request.text);
               return Result.isOk(saved) ? saved.value : { status: 'failed', detail: saved.error.message };
            }
         },
         'partial'
      ),
      defineIpcHandlers(
         questIpc,
         {
            getConnectionStatus: () => {
               if (!quest.devices.listTargets().some((target) => target.status === 'ready')) void quest.devices.refresh();
               return quest.devices.getConnectionStatus();
            },
            getHostStatus: () => ({ questPluggedIn: false, bluetooth: 'unknown' }),
            ownerSignedIn: () => owner.signedIn(),
            startOwnerSignIn: () => owner.start(),
            openOwnerSignIn: async () => {
               const url = owner.verificationUrl();
               if (url) await native.openLink(url);
            },
            waitForOwner: () => owner.wait(),
            cancelOwnerSignIn: () => owner.cancel(),
            signOutOwner: () => owner.signOut(),
            proveOwner: ({ challenge }) => owner.prove(challenge),
            pairWireless: async (request) => (await quest.devices.pairWireless(request)).tap(() => headsets?.accept()),
            disconnectWireless: async ({ targetId }) => {
               headsets?.hold(targetId);
               const disabled = await quest.devices.disableWireless(targetId);
               if (Result.isError(disabled)) headsets?.unhold(targetId);
               return disabled;
            },
            installCompanion: ({ targetId }) => quest.devices.installCompanion(targetId),
            refreshHeadsets: async () => {
               await headsets?.retry();
               await quest.devices.refresh();
            },
            ...(headsets && { forgetHeadset: async ({ targetId }) => Result.map(await headsets.forget(targetId), () => null) })
         },
         'partial'
      ),
      defineIpcHandlers(questLocalIpc, {
         openWirelessSettings: quest.openLocalWirelessSettings,
         pair: quest.pairLocal
      })
   ]);

   const ready = Result.tryPromise({ try: () => remote.restore(), catch: causeMessage }).then(() => {
      if (state === 'starting') state = 'ready';
   });

   async function invoke(channel: string, ...args: IpcTransportValue[]) {
      if (isDisposed()) throw new IpcInvokeError(createProblem('mobile.request-failed'));
      await ready;
      if (isDisposed()) throw new IpcInvokeError(createProblem('mobile.request-failed'));
      const result = await router.invoke(channel, args, undefined);
      if (Result.isError(result)) throw new IpcInvokeError(result.error);
      return ipcTransportValueSchema.parse(result.value);
   }

   function subscribeAll(listener: EventListener) {
      if (isDisposed()) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
   }

   function openUrl(link: string) {
      if (isDisposed() || !URL.canParse(link)) return;
      const parsedUrl = new URL(link);
      const scheme = parsedUrl.protocol.slice(0, -1).toLowerCase();

      if (mapLinkSchemes.some((candidate) => candidate === scheme)) {
         void mapLinkQueue.run(async () => {
            const parsed = parseMapLink(link);
            if (parsed.status === 'invalid') {
               mapLinks.publish({ status: 'rejected', issue: parsed.issue });
               return;
            }
            const found = await beatSaver.getByKey(parsed.key);
            mapLinks.publish({ status: 'ready', key: parsed.key, map: Result.isOk(found) ? found.value.summary : null });
         });
         return;
      }

      if (scheme === modelLinkScheme) {
         void modelLinkQueue.run(async () => {
            const parsed = parseModelLink(link);
            if (parsed.status === 'invalid') {
               modelLinks.publish({ status: 'rejected', issue: parsed.issue });
               return;
            }
            const found = await modelAssets.getById(parsed.id);
            modelLinks.publish({ status: 'ready', id: parsed.id, model: Result.isOk(found) ? found.value.summary : null });
         });
         return;
      }

      if (scheme === playlistLinkScheme) {
         const parsed = parsePlaylistLink(link);
         playlistLinks.publish(
            parsed.status === 'ok' ? { status: 'ready', source: { kind: 'url', url: parsed.url } } : { status: 'rejected', issue: parsed.issue }
         );
         return;
      }

      if (scheme === encoreProtocol) {
         if (parsedUrl.host === modRepositoryLinkAction) {
            repositoryLinks.publish(parseModRepositoryLink(link));
            return;
         }
         const token = launchLinkGuard.next();
         void resolveLaunchLink(link, getInstall, getLaunchEnvironment).then((resolved) => {
            if (launchLinkGuard.isCurrent(token)) launchLinks.publish(resolved);
         });
      }
   }

   function dispose() {
      if (isDisposed()) return;
      state = 'disposed';
      headsets?.dispose();
      remote.dispose();
      void operations.dispose();
      listeners.clear();
   }

   return { ready, invoke, subscribeAll, openUrl, dispose };
}

async function chooseModImport(request: TargetModRequest, native: NativeActions, targets: TargetRegistry): Promise<ModImportChoice> {
   const choice = await native.chooseFile(isQuestTargetId(request.targetId) ? ['qmod'] : ['dll', 'zip', 'qmod']);
   if (Result.isError(choice)) return { status: 'selected', preview: invalidModAction(request, 'inspect-failed', choice.error.message) };
   const picked = choice.value;
   if (picked.status === 'cancelled') return picked;

   try {
      return { status: 'selected', preview: await uploadModToTarget(targets, request, picked) };
   } finally {
      const removed = await Result.tryPromise({ try: () => rm(picked.path, { force: true }), catch: causeMessage });
      if (Result.isOk(removed)) await Result.tryPromise({ try: () => rmdir(dirname(picked.path)), catch: causeMessage });
   }
}
