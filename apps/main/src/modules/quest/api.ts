import { defineDomainApi, targetProcedure } from '@/lib/api';
import { operationResultSchema } from '@/modules/operations/contract';
import { questPatchRequestSchema, questPatchVersionsSchema, questStateSchema } from '@/modules/quest/contract';

export const questApi = defineDomainApi(
   'quest',
   {
      getState: targetProcedure({ capability: 'patch-game', output: questStateSchema }),
      getPatchVersions: targetProcedure({ capability: 'patch-game', output: questPatchVersionsSchema }),
      patch: targetProcedure({ capability: 'patch-game', input: questPatchRequestSchema, output: operationResultSchema }),
      unmod: targetProcedure({ capability: 'patch-game', output: operationResultSchema }),
      stopGame: targetProcedure({ capability: 'launch-install', output: operationResultSchema })
   },
   { snapshot: questStateSchema }
);
