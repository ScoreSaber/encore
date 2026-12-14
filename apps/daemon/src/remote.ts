import { createQuestDaemon } from './daemon';
import { runMobileDaemon } from './mobile';

runMobileDaemon('phone', (core, { findConnectPort }) => createQuestDaemon(core, { endpoint: null, findConnectPort }));
