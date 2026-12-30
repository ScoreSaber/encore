import { Result } from 'better-result';
import { expect, test, vi } from 'vite-plus/test';

import { createInstallTestbed, writeInstallFolder } from '@/modules/installs/main/install-registry.fixture';
import { createDefaultLaunchOptions, type FrameAffinityResult, type LaunchOptions } from '@/modules/launch/contract';
import { elevatedLaunchCommand, type LaunchCommand, type LaunchRuntime } from '@/modules/launch/main/launch-runtime';
import { createLaunchService } from '@/modules/launch/main/launch-service';
import { ensureProtonCompatData, validateProtonFolder } from '@/modules/launch/main/proton';
import { waitForOperation } from '@/modules/operations/main/operation-waiting.fixture';
import { parseLaunchLink } from '@/modules/shortcuts/contract';

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

test('passes launch options as argv entries and rejects ones that could carry a command', async () => {
   const harness = await createHarness('win32');
   const options = (overrides: Partial<LaunchOptions>): LaunchOptions => ({
      flags: [],
      args: [],
      wrapper: [],
      environment: {},
      runAsAdmin: false,
      closeEncore: false,
      ...overrides
   });

   for (const invalid of [options({ args: ['--room\n--fpfc'] }), options({ environment: { 'x;Start-Process calc;#': '1' }, runAsAdmin: true })]) {
      expect(await harness.launch.preview({ installId: harness.install.id, options: invalid })).toMatchObject({ issue: 'invalid-options' });
   }
   expect(harness.spawned).toEqual([]);

   await harness.start(options({ flags: ['fpfc'], args: ['--room', 'my room; rm -rf ~'], environment: { SOME_ENV_VAR: '1' } }));

   expect(harness.spawned).toMatchObject([
      {
         executablePath: join(harness.install.path, 'Beat Saber.exe'),
         args: ['--no-yeet', 'fpfc', '--room', 'my room; rm -rf ~'],
         env: { SOME_ENV_VAR: '1', SteamAppId: '620980' }
      }
   ]);
});

test('runs the Windows build through Proton on Linux', async () => {
   const harness = await createHarness('linux');

   await harness.start({ flags: [], args: [], wrapper: ['mangohud', 'gamemoderun'], environment: {}, runAsAdmin: true, closeEncore: false });

   expect(harness.spawned).toMatchObject([
      {
         executablePath: 'mangohud',
         args: ['gamemoderun', join(harness.protonPath, 'proton'), 'run', join(harness.install.path, 'Beat Saber.exe'), '--no-yeet'],
         runAsAdmin: false,
         env: {
            WINEDLLOVERRIDES: 'winhttp=n,b',
            STEAM_COMPAT_DATA_PATH: join(harness.dataPath, 'compatdata'),
            STEAM_COMPAT_INSTALL_PATH: harness.install.path
         }
      }
   ]);
});

test('hands elevated launch values to powershell as data rather than script', () => {
   const payload = '’ ; Start-Process calc; #';
   const elevated = elevatedLaunchCommand({
      executablePath: "C:\\Games\\Todd's Beat Saber\\Beat Saber.exe",
      args: ['--room', payload, 'C:\\my dir\\', 'say "hi"'],
      workingDirectory: "C:\\Games\\Todd's Beat Saber",
      env: { SOME_ENV_VAR: payload },
      runAsAdmin: true
   });

   expect(elevated.args.join(' ')).not.toMatch(/calc|Todd/);
   expect(elevated.env).toEqual({
      SOME_ENV_VAR: payload,
      ENCORE_LAUNCH_FILE: "C:\\Games\\Todd's Beat Saber\\Beat Saber.exe",
      ENCORE_LAUNCH_DIRECTORY: "C:\\Games\\Todd's Beat Saber",
      ENCORE_LAUNCH_ARGS: `--room "${payload}" "C:\\my dir\\\\" "say \\"hi\\""`
   });
});

test('stops the close-encore watchdog once an uncancelable operation starts', async () => {
   const harness = await createHarness('linux');
   let stopped = false;
   void harness.watchdogExited.then(() => (stopped = true));

   await harness.start({ flags: [], args: [], wrapper: [], environment: {}, runAsAdmin: false, closeEncore: true });
   await Promise.resolve();
   expect(stopped).toBe(false);

   harness.operations.create({ kind: 'patch', title: 'Patching Quest', cancelable: false });
   await harness.watchdogExited;
});

test('a shortcut uses the saved Performance cores preference without persisting the launch marker', async () => {
   const { launch, install, start, spawned, startFrameAffinity } = await createHarness('linux', { steamFrame: true, version: '1.44.1' });
   const installId = install.id;
   const link = parseLaunchLink(`encore://launch?install=${installId}&frameAffinity=1`);
   if (link.status !== 'ok') throw new Error('Invalid shortcut');
   const { options } = link.request;
   expect(options.frameAffinity).toBeUndefined();
   expect(await launch.preview(link.request)).toMatchObject({ status: 'ok', frameAffinityAvailable: true });

   const saved = { ...options, frameAffinity: true };
   await launch.updateOptions({ installId, options: saved });
   await start(options);
   const marker = spawned[0]?.env.ENCORE_FRAME_LAUNCH;
   expect(marker).toMatch(/^[a-f0-9]{32}$/);
   expect(startFrameAffinity).toHaveBeenCalledWith(3, install.path, marker, 'player-sha256');
   expect((await launch.getState()).lastLaunch?.options).toEqual(saved);
});

test('older clients can save other options without clearing Performance cores, but an explicit opt-out wins', async () => {
   const { launch, install, start, startFrameAffinity } = await createHarness('linux', { steamFrame: true });
   const installId = install.id;
   const options = createDefaultLaunchOptions();
   await launch.updateOptions({ installId, options: { ...options, frameAffinity: true } });
   await launch.updateOptions({ installId, options: { ...options, closeEncore: true } });
   expect(await launch.getOptions({ installId })).toMatchObject({ closeEncore: true, frameAffinity: true });
   await start({ ...options, frameAffinity: false });
   expect(startFrameAffinity).not.toHaveBeenCalled();
});

test('skips Performance cores on desktop, with emulation or when native preparation falls back to x64', async () => {
   for (const host of [{ steamFrame: false }, { steamFrame: true, emulate: true }, { steamFrame: true, fallback: true }]) {
      const harness = await createHarness('linux', host);
      const options: LaunchOptions = { ...createDefaultLaunchOptions(), frameAffinity: true, flags: host.emulate ? ['emulate-x64'] : [] };
      const preview = await harness.launch.preview({ installId: harness.install.id, options });
      if (preview.status !== 'ok') throw new Error('Expected a ready launch');
      if (host.fallback) expect(preview.frameAffinityAvailable).toBe(true);
      else expect(preview.frameAffinityAvailable).toBeFalsy();
      await harness.start(options);
      expect(harness.spawned[0]?.env).not.toHaveProperty('ENCORE_FRAME_LAUNCH');
      expect(harness.startFrameAffinity).not.toHaveBeenCalled();
      if (host.fallback) expect((await harness.launch.getState()).frameAffinity?.status).toBe('skipped');
   }
});

test('a late affinity result cannot mark a new launch with the same PID', async () => {
   const harness = await createHarness('linux', { steamFrame: true });
   const first = Promise.withResolvers<FrameAffinityResult>();
   harness.startFrameAffinity.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error('Worker exited'));
   const options = { ...createDefaultLaunchOptions(), frameAffinity: true };
   await harness.start(options);
   harness.exits[0]?.();
   await Promise.resolve();
   await harness.start(options);
   first.resolve('applied');
   await Promise.resolve();
   expect((await harness.launch.getState()).frameAffinity?.status).toBe('incomplete');
});

async function createHarness(platform: NodeJS.Platform, arm64?: { steamFrame: boolean; version?: string; fallback?: boolean }) {
   const steamFrame = arm64?.steamFrame ?? false;
   const { dataPath, installRoot, settingsStore, registry, operations, register } = await createInstallTestbed();
   const install = await register(await writeInstallFolder(join(installRoot, 'Beat Saber'), arm64 ? (arm64.version ?? '1.47.0') : undefined));
   const protonPath = join(dataPath, 'Proton');
   if (platform === 'linux') {
      await mkdir(protonPath);
      await writeFile(join(protonPath, 'proton'), 'stub', { mode: 0o755 });
      await settingsStore.updateLibrarySettings({ protonPath });
   }
   const startFrameAffinity = vi.fn(() => Promise.resolve<FrameAffinityResult>('applied'));
   const exits: (() => void)[] = [];
   const spawned: LaunchCommand[] = [];
   const watchdogExit = Promise.withResolvers<void>();
   const runtime: LaunchRuntime = {
      platform,
      steamFrame,
      readSteamClient: () => Promise.resolve({ status: 'missing' }),
      isLinuxSteamRunning: () => Promise.resolve(true),
      readOculusClient: () => Promise.resolve({ status: 'missing' }),
      readLinuxHost: () => Promise.resolve({ steamClientPath: join(dataPath, 'steam'), nixOs: false, flatpak: false, steamFrame, reaperPath: null }),
      validateProtonFolder,
      findProton: () => Promise.resolve(null),
      prepareProtonCompatData: ensureProtonCompatData,
      startSteamClient: () => Promise.resolve(Result.ok({ pid: 1 })),
      startOculusClient: () => Promise.resolve(Result.ok({ pid: 2 })),
      spawn: (command) => {
         spawned.push(command);
         const exit = Promise.withResolvers<void>();
         exits.push(exit.resolve);
         return Promise.resolve(Result.ok({ pid: 3, exited: exit.promise, stop: exit.resolve }));
      },
      prepareWatchdog: () => Promise.resolve(Result.ok({ executablePath: 'watchdog', args: [], workingDirectory: dataPath })),
      spawnWatchdog: () => Promise.resolve(Result.ok({ pid: 4, exited: watchdogExit.promise, stop: () => watchdogExit.resolve() }))
   };
   const launch = createLaunchService({
      settingsStore,
      registry,
      operations,
      runtime,
      startFrameAffinity,
      prepareArm64: arm64
         ? async ({ preferNative }) =>
              Result.ok(preferNative && !arm64.fallback ? { environment: { ARMONICA_RUNTIME: 'runtime' }, playerSha256: 'player-sha256' } : null)
         : undefined,
      storeClientDelayMs: 0
   });

   return {
      dataPath,
      protonPath,
      startFrameAffinity,
      exits,
      install,
      launch,
      spawned,
      operations,
      watchdogExited: watchdogExit.promise,
      start: async (options: LaunchOptions) => {
         const started = await launch.start({ installId: install.id, options });
         if (Result.isError(started)) throw new Error('the launch did not start');

         expect(await waitForOperation(operations, started.value.id)).toMatchObject({ status: 'completed' });
      }
   };
}
