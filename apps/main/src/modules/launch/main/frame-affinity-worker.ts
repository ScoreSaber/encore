// A separate Electron entry point so placement can finish after Resource saver closes Encore.
import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { accessSync, constants, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

const game = 'Beat Saber.exe';
const workers = ['UnityGfxDeviceW', 'dxvk-submit', 'dxvk-queue', 'dxvk-cs'];
const taskset = '/usr/bin/taskset';
const uid = process.getuid?.();
const skipped = 10;
const incomplete = 11;
const applied = 20;

function cpuMask(path: string) {
   const hex = /^Cpus_allowed:\s*([\da-f,]+)$/m.exec(readFileSync(join(path, 'status'), 'utf8'))?.[1];
   return hex ? BigInt('0x' + hex.replaceAll(',', '')) : 0n;
}

function cpuCapacity(cpu: number) {
   return Number(readFileSync(`/sys/devices/system/cpu/cpu${cpu}/cpu_capacity`, 'utf8'));
}

export function performanceCores(allowed: bigint, capacity = cpuCapacity) {
   const tiers = new Map<number, bigint>();
   for (let cpu = 0, bit = 1n; bit <= allowed; cpu++, bit <<= 1n) {
      if (!(allowed & bit)) continue;
      const value = capacity(cpu);
      if (!Number.isSafeInteger(value) || value <= 0) return;
      tiers.set(value, (tiers.get(value) ?? 0n) | bit);
   }

   // Only narrow a clear two-tier layout. Never put all nine threads on one CPU.
   if (tiers.size !== 2) return;
   const fast = tiers.get(Math.max(...tiers.keys())) ?? 0n;
   if (fast & (fast - 1n)) return { allowed, fast };
}

// Hold each proc directory for the lifetime of this worker. Reads fail if a PID is recycled.
function pinProcess(pid: string) {
   return `/proc/self/fd/${openSync(`/proc/${pid}`, constants.O_DIRECTORY | constants.O_RDONLY)}`;
}

function environment(path: string) {
   if (statSync(path).uid !== uid) return [];
   return readFileSync(join(path, 'environ'), 'utf8').split('\0');
}

function matches(path: string, marker: string, install: string) {
   if (readFileSync(join(path, 'comm'), 'utf8') !== game + '\n') return false;
   const env = environment(path);
   return (
      env.includes(marker) &&
      env.includes('SteamAppId=620980') &&
      env.includes('STEAM_COMPAT_APP_ID=620980') &&
      env.includes('STEAM_COMPAT_INSTALL_PATH=' + install) &&
      readlinkSync(join(path, 'cwd')) === realpathSync(install)
   );
}

function findGames(marker: string, install: string) {
   return readdirSync('/proc').filter((pid) => {
      if (!/^\d+$/.test(pid)) return false;
      try {
         return matches('/proc/' + pid, marker, install);
      } catch {
         // Unrelated processes can disappear or deny access.
         return false;
      }
   });
}

type Thread = { tid: string; path: string; name: string; start: string };

function identify(path: string, tid: string): Thread {
   // Field 22 is the start time. The name in parentheses may itself contain spaces or parentheses.
   const stat = readFileSync(join(path, 'stat'), 'utf8');
   const end = stat.lastIndexOf(') ');
   const start = stat.slice(end + 2).split(' ')[19];
   if (end < 0 || !start) throw new Error('Missing thread identity');
   return { tid, path, name: stat.slice(stat.indexOf('(') + 1, end), start };
}

export function snapshot(root: string, pid: string) {
   const tasks = join(root, 'task');
   let main: Thread | undefined;
   const threads: Thread[] = [];
   try {
      for (const tid of readdirSync(tasks)) {
         const thread = identify(join(tasks, tid), tid);
         if (tid === pid) main = thread;
         else if (workers.includes(thread.name)) threads.push(thread);
      }
   } catch {
      // A thread exited mid-scan. Wait for another complete snapshot.
      return;
   }
   if (main?.name !== game || !workers.every((name) => threads.filter((thread) => thread.name === name).length === 2)) return;
   return [...threads, main];
}

function verify(thread: Thread, mask: bigint) {
   const { path, tid } = thread;
   return cpuMask(path) === mask && statSync(path).uid === uid && isDeepStrictEqual(identify(path, tid), thread);
}

export function apply(threads: Thread[], live: () => boolean, cores: { allowed: bigint; fast: bigint }) {
   // Check all nine before the first change. Change the main thread last.
   if (!threads.every((thread) => verify(thread, cores.allowed))) return skipped;
   let attempted = false;
   try {
      for (const thread of threads) {
         if (!live() || !verify(thread, cores.allowed)) return attempted ? incomplete : skipped;
         attempted = true;
         execFileSync(taskset, ['-p', '0x' + cores.fast.toString(16), thread.tid], { stdio: 'ignore', env: {}, timeout: 1_000 });
         if (!verify(thread, cores.fast)) return incomplete;
      }
      return live() && threads.every((thread) => verify(thread, cores.fast)) ? applied : incomplete;
   } catch {
      // A failed command may still have set a mask. Never widen a thread's current policy.
      return attempted ? incomplete : skipped;
   }
}

async function run() {
   const [, , install, launcher, digest] = process.argv;
   const token = process.env.ENCORE_FRAME_LAUNCH;
   if (!install || !isAbsolute(install) || !launcher || !/^\d+$/.test(launcher) || Number(launcher) <= 1) return skipped;
   if (!token || !/^[a-f0-9]{32}$/.test(token)) return skipped;
   if (process.platform !== 'linux' || process.arch !== 'arm64' || !uid || uid !== process.geteuid?.()) return skipped;
   accessSync(taskset, constants.X_OK);
   const marker = 'ENCORE_FRAME_LAUNCH=' + token;
   const parent = pinProcess(launcher);
   const running = () => environment(parent).includes(marker);
   if (!running() || hash('sha256', readFileSync(join(install, game))) !== digest) return skipped;

   // Match the tested 35 s placement time, after Unity initializes its worker pools.
   // Two half-second samples must agree before the first write.
   const deadline = performance.now() + 50_000;
   await delay(34_000);
   let target: { pid: string; root: string } | undefined;
   let previous: Thread[] | undefined;
   while (performance.now() < deadline) {
      await delay(500);
      if (!running()) return skipped;
      const games = findGames(marker, install);
      const pid = games[0];
      if (games.length > 1 || (target && target.pid !== pid)) return skipped;
      if (!pid) continue;
      target ??= { pid, root: pinProcess(pid) };
      const { root } = target;
      const threads = snapshot(root, pid);
      if (threads && isDeepStrictEqual(threads, previous)) {
         // The helper inherits Encore's mask. Skip games with custom affinity.
         const cores = performanceCores(cpuMask('/proc/self'));
         if (!cores) return skipped;
         return apply(threads, () => running() && matches(root, marker, install), cores);
      }
      previous = threads;
   }
   return skipped;
}

if (import.meta.main) process.exitCode = await run().catch(() => skipped);
