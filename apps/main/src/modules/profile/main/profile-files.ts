import { Result } from 'better-result';

import type { TargetUploadFailure } from '@/lib/api';
import { createProblem } from '@/lib/errors';
import { writeFileAtomic } from '@/lib/filesystem/atomic-write';
import { pathExistsSafely } from '@/lib/filesystem/path';
import { profileFileSchema, type ProfileFileRequest, type ProfileStatus, type ProfileWrite } from '@/modules/profile/contract';
import { receiveProfile } from '@/modules/profile/main/profile-merge';

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function createProfileFiles(options: { appDataPath: string; isGameRunning?: () => Promise<boolean> }) {
   async function status(): Promise<ProfileStatus> {
      const [running, ...present] = await Promise.all([
         options.isGameRunning ? options.isGameRunning() : Promise.resolve(false),
         ...profileFileSchema.options.map((name) => pathExistsSafely(join(options.appDataPath, name)))
      ]);
      return {
         files: profileFileSchema.options.filter((_name, index) => present[index]),
         problem: running ? createProblem('profile.game-running').message : null
      };
   }

   async function read(request: ProfileFileRequest): Promise<Result<AsyncIterable<Uint8Array>, TargetUploadFailure>> {
      const filePath = join(options.appDataPath, request.name);
      if (!(await pathExistsSafely(filePath))) {
         return Result.err({ kind: 'not-found', ...createProblem('profile.missing', { path: request.name }) });
      }
      return Result.ok(createReadStream(filePath));
   }

   async function write(request: ProfileWrite, source: AsyncIterable<Uint8Array>): Promise<Result<void, TargetUploadFailure>> {
      if (await options.isGameRunning?.()) {
         return Result.err({ kind: 'unavailable', ...createProblem('profile.game-running') });
      }

      const filePath = join(options.appDataPath, request.name);
      const current = await Result.tryPromise(() => readFile(filePath));
      if (Result.isError(current) || createHash('sha1').update(current.value).digest('hex') !== request.expected) {
         return Result.err({ kind: 'invalid', ...createProblem('profile.changed', { path: request.name }) });
      }

      const contents = await receiveProfile(request.name, source);
      if (Result.isError(contents)) return Result.err({ kind: 'invalid', ...contents.error });

      const written = await writeFileAtomic(filePath, contents.value);
      if (Result.isError(written)) return Result.err({ kind: 'unavailable', ...createProblem('profile.write-failed', { path: request.name }) });
      return Result.ok(undefined);
   }

   return { status, read, write };
}
