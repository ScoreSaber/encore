import { Result } from 'better-result';

import { execFileSync } from 'node:child_process';

export function readDevelopmentVersion(appVersion: string) {
   const revision = Result.try(() =>
      execFileSync('git', ['rev-parse', '--short=6', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
   );
   return Result.isOk(revision) ? revision.value : appVersion;
}
