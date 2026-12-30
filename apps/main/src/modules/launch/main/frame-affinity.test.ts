import { expect, onTestFinished, test, vi } from 'vite-plus/test';

import { apply, performanceCores, snapshot } from '@/modules/launch/main/frame-affinity-worker';

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock(import('node:child_process'), () => ({ execFileSync: vi.fn() }));

test('selects the faster tier only among allowed CPUs and skips ambiguous layouts', () => {
   const capacities = [800, 1024, 300, 800, 300];
   expect(performanceCores(0b11101n, (cpu) => capacities[cpu] ?? 0)).toEqual({ allowed: 0b11101n, fast: 0b01001n });
   expect(performanceCores(0b11111n, (cpu) => capacities[cpu] ?? 0)).toBeUndefined();
   expect(performanceCores(0b111n, () => 800)).toBeUndefined();
   expect(performanceCores(0b111n, (cpu) => (cpu === 0 ? 800 : 300))).toBeUndefined();
});

test.skipIf(process.platform !== 'linux')('checks the entire thread set before narrowing any mask and changes the main thread last', () => {
   const root = mkdtempSync(join(tmpdir(), 'encore-threads-'));
   onTestFinished(() => rmSync(root, { recursive: true, force: true }));
   const roles = ['UnityGfxDeviceW', 'dxvk-submit', 'dxvk-queue', 'dxvk-cs'];
   const setMask = (tid: string, mask: string) => writeFileSync(join(root, 'task', tid, 'status'), 'Cpus_allowed:\t' + mask + '\n');
   for (const [index, name] of ['Beat Saber.exe', ...roles, ...roles, 'OtherWorker'].entries()) {
      const tid = String(100 + index);
      const path = join(root, 'task', tid);
      mkdirSync(path, { recursive: true });
      writeFileSync(join(path, 'stat'), tid + ' (' + name + ') S ' + '0 '.repeat(18) + '42\n');
      setMask(tid, '1f');
   }
   const threads = snapshot(root, '100');
   if (!threads) throw new Error('Missing threads');
   const taskset = vi.mocked(execFileSync);
   taskset.mockImplementation((_, args) => {
      if (Array.isArray(args)) setMask(args[2], args[1].slice(2));
      return Buffer.alloc(0);
   });

   const cores = performanceCores(0x1fn, (cpu) => (cpu < 2 ? 216 : 855));
   if (!cores) throw new Error('Missing performance cores');
   setMask('100', '0c');
   expect(apply(threads, () => true, cores)).toBe(10);
   expect(taskset).not.toHaveBeenCalled();
   setMask('100', '1f');
   expect(apply(threads, () => true, cores)).toBe(20);
   expect(taskset).toHaveBeenCalledTimes(9);
   expect(taskset).toHaveBeenLastCalledWith('/usr/bin/taskset', ['-p', '0x1c', '100'], expect.anything());
   expect(threads.map((thread) => thread.tid)).not.toContain('109');
});
