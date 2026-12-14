import { Result } from 'better-result';

import type { TargetUploadFailure } from '@/lib/api';
import { createProblem } from '@/lib/errors';
import {
   profileFileSchema,
   type ProfileFile,
   type ProfileFileRequest,
   type ProfileRequest,
   type ProfileStatus,
   type ProfileWrite
} from '@/modules/profile/contract';
import { receiveProfile } from '@/modules/profile/main/profile-merge';
import { beatSaberPackageId, questInstallId } from '@/modules/quest/contract';
import type { QuestConnection, QuestDeviceService } from '@/modules/quest/main/quest-device-service';
import type { QuestMutationLock } from '@/modules/quest/main/quest-mutation-lock';
import { questDataKeeperDir, questGameFilesDir } from '@/modules/quest/main/quest-paths';
import { publishPlayerData, replaceGameFile } from '@/modules/quest/main/quest-player-data';
import type { TargetId } from '@/modules/targets/contract';

import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function createQuestProfile(options: { devices: QuestDeviceService; mutations: QuestMutationLock; stagingRoot: string }) {
   async function status(targetId: TargetId, request: ProfileRequest): Promise<ProfileStatus> {
      const connection = connectionFor(targetId, request);
      if (Result.isError(connection)) return { files: [], problem: null };

      const { client, serial } = connection.value;
      const [running, ...resolved] = await Promise.all([
         client.packageRunning(serial, beatSaberPackageId),
         ...profileFileSchema.options.map((name) => resolveFile(connection.value, name))
      ]);
      const files = profileFileSchema.options.filter((_name, index) => resolved[index] !== null);
      const problem = Result.isError(running) ? running.error.message : running.value ? createProblem('profile.game-running').message : null;
      return { files, problem };
   }

   async function read(targetId: TargetId, request: ProfileFileRequest): Promise<Result<AsyncIterable<Uint8Array>, TargetUploadFailure>> {
      const connection = connectionFor(targetId, request);
      if (Result.isError(connection)) return Result.err({ kind: 'unavailable', ...connection.error });

      const target = await resolveFile(connection.value, request.name);
      if (!target) return Result.err({ kind: 'not-found', ...createProblem('profile.missing', { path: request.name }) });

      const localPath = join(options.stagingRoot, randomUUID());
      await Result.tryPromise(() => mkdir(options.stagingRoot, { recursive: true }));
      const pulled = await connection.value.client.pull(connection.value.serial, target.path, localPath);
      if (Result.isError(pulled)) {
         await rm(localPath, { force: true });
         return Result.err({ kind: 'not-found', ...pulled.error });
      }
      return Result.ok(removeAfter(localPath));
   }

   async function write(targetId: TargetId, request: ProfileWrite, source: AsyncIterable<Uint8Array>): Promise<Result<void, TargetUploadFailure>> {
      const connection = connectionFor(targetId, request);
      if (Result.isError(connection)) return Result.err({ kind: 'unavailable', ...connection.error });

      const job = options.mutations.acquire(targetId);
      if (Result.isError(job)) return Result.err({ kind: 'unavailable', ...job.error });

      const { client, serial } = connection.value;
      const localPath = join(options.stagingRoot, randomUUID());
      try {
         const running = await client.packageRunning(serial, beatSaberPackageId);
         if (Result.isError(running)) return Result.err({ kind: 'unavailable', ...running.error });
         if (running.value) return Result.err({ kind: 'unavailable', ...createProblem('profile.game-running') });

         const target = await resolveFile(connection.value, request.name);
         if (!target) return Result.err({ kind: 'invalid', ...createProblem('profile.changed', { path: request.name }) });

         const current = await client.sha1Files(serial, [target.path]);
         if (Result.isError(current) || current.value !== request.expected) {
            return Result.err({ kind: 'invalid', ...createProblem('profile.changed', { path: request.name }) });
         }

         const contents = await receiveProfile(request.name, source);
         if (Result.isError(contents)) return Result.err({ kind: 'invalid', ...contents.error });

         const saved = await Result.tryPromise(async () => {
            await mkdir(options.stagingRoot, { recursive: true });
            await writeFile(localPath, contents.value);
         });
         if (Result.isError(saved)) return Result.err({ kind: 'unavailable', ...createProblem('profile.write-failed', { path: request.name }) });

         const replaced = target.dataKeeper
            ? await publishPlayerData(connection.value, localPath, target.path)
            : await replaceGameFile(connection.value, localPath, target.path);
         if (Result.isError(replaced)) return Result.err({ kind: 'unavailable', ...replaced.error });
         return Result.ok(undefined);
      } finally {
         await rm(localPath, { force: true });
         job.value.release();
      }
   }

   function connectionFor(targetId: TargetId, request: ProfileRequest) {
      if (request.installId !== questInstallId) return Result.err(createProblem('quest.game.not-found'));
      return options.devices.getConnection(targetId);
   }

   return { status, read, write };
}

async function resolveFile({ client, serial }: QuestConnection, name: ProfileFile) {
   const dataKeeperPath = `${questDataKeeperDir}/${name}`;
   const inDataKeeper = await client.fileExists(serial, dataKeeperPath);
   if (Result.isOk(inDataKeeper) && inDataKeeper.value) return { path: dataKeeperPath, dataKeeper: true };

   const gameFilesPath = `${questGameFilesDir}/${name}`;
   const inGameFiles = await client.fileExists(serial, gameFilesPath);
   if (Result.isOk(inGameFiles) && inGameFiles.value) return { path: gameFilesPath, dataKeeper: false };

   return null;
}

async function* removeAfter(path: string) {
   try {
      yield* createReadStream(path);
   } finally {
      await rm(path, { force: true });
   }
}
