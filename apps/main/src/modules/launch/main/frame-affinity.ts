import { Result } from 'better-result';

import type { FrameAffinityResult } from '@/modules/launch/contract';
import type { AppLogWriter } from '@/modules/support/main/app-log';

import { spawn } from 'node:child_process';
import { join } from 'node:path';

// Detached so Resource saver can exit while the game starts.
export async function startFrameAffinity(
   pid: number,
   install: string,
   marker: string,
   playerSha256: string,
   log: AppLogWriter
): Promise<FrameAffinityResult> {
   const started = Result.try(() =>
      spawn(process.execPath, [join(import.meta.dirname, 'frame-affinity-worker.js'), install, String(pid), playerSha256], {
         cwd: install,
         env: { ELECTRON_RUN_AS_NODE: '1', ENCORE_FRAME_LAUNCH: marker },
         detached: true,
         stdio: 'ignore'
      })
   );
   if (Result.isError(started)) return 'skipped';

   const child = started.value;
   const result = await new Promise<FrameAffinityResult>((resolve) => {
      child.once('error', () => resolve('skipped'));
      child.once('exit', (code) => resolve(code === 20 ? 'applied' : code === 10 ? 'skipped' : 'incomplete'));
      child.unref();
   });
   if (result === 'applied') void log.info('Frame affinity applied to nine Beat Saber threads.');
   if (result === 'incomplete') void log.warn('Frame affinity could be incomplete. Restart Beat Saber to reset thread affinity.');
   return result;
}
