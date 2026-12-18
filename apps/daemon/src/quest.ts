import { createQuestDaemon } from './daemon';
import { runMobileDaemon } from './mobile';
import { withQuestReceiver } from './quest-receiver';

runMobileDaemon('headset', (core, adb) => withQuestReceiver(core, createQuestDaemon(core, adb)));
