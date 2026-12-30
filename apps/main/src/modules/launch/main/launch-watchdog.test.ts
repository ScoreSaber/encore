import { Result } from 'better-result';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';

import { createLaunchWatchdog } from '@/modules/launch/main/launch-watchdog';

import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const getAppPath = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath } }));

test.runIf(process.platform === 'linux')('Resource saver keeps a valid working directory after AppImage cleanup', async () => {
   const root = await mkdtemp(join(tmpdir(), 'encore-watchdog-'));
   onTestFinished(() => {
      vi.unstubAllEnvs();
      return rm(root, { recursive: true, force: true });
   });
   const extracted = join(root, 'temporary runtime');
   const watchdog = join(extracted, 'build', 'watchdog', 'encore-watchdog');
   await mkdir(dirname(watchdog), { recursive: true });
   await writeFile(watchdog, '', { mode: 0o755 });
   getAppPath.mockReturnValue(extracted);
   vi.stubEnv('FLATPAK_ID', undefined);
   vi.stubEnv('APPIMAGE', join(root, 'Encore.AppImage'));

   const command = await createLaunchWatchdog(root)();
   if (Result.isError(command)) throw new Error(command.error.code);
   await rm(extracted, { recursive: true });
   await access(command.value.workingDirectory);
   expect(command.value.workingDirectory).toBe(root);
});
