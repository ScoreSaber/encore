import type { QuestDaemon } from './daemon';
import type { MobileCore } from './mobile-core';

import { translate } from '@/lib/messages';
import { createReceiverIdentityStore } from '@/modules/receiver/main/receiver-identity';
import { createReceiverServer } from '@/modules/receiver/main/receiver-server';

export function withQuestReceiver(core: MobileCore, quest: QuestDaemon) {
   const name = translate('quest.receiverName');
   const receiver = createReceiverServer({
      settingsStore: core.settingsStore,
      identityStore: createReceiverIdentityStore({ secretStore: core.secretStore }),
      implementations: [],
      attached: quest.questTarget,
      getSecretStoreAvailability: core.secretStore.getAvailability,
      name,
      getTarget: () => ({
         id: 'receiver-local',
         kind: 'remote',
         name,
         status: 'ready',
         capabilities: [],
         message: quest.devices.listTargets().length > 0 ? undefined : translate('quest.standaloneDisconnected')
      })
   });
   let unsubscribeSettings: (() => void) | null = null;

   return {
      ...quest,
      receiver,
      async start() {
         await quest.start();
         unsubscribeSettings ??= core.settingsStore.subscribe((snapshot) => void receiver.reconcile(snapshot));
         await receiver.reconcile();
      },
      async stop() {
         unsubscribeSettings?.();
         unsubscribeSettings = null;
         await receiver.stop();
         await quest.stop();
      }
   };
}
