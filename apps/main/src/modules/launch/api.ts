import { defineDomainApi, targetProcedure } from '@/lib/api';
import {
   launchOptionsRequestSchema,
   launchOptionsResultSchema,
   launchOptionsSchema,
   launchPreviewSchema,
   launchRequestBodySchema,
   launchResultSchema,
   launchStateSchema
} from '@/modules/launch/contract';

export const launchApi = defineDomainApi(
   'launch',
   {
      getState: targetProcedure({
         capability: 'launch-install',
         output: launchStateSchema.nullable()
      }),
      getOptions: targetProcedure({
         capability: 'launch-install',
         input: launchOptionsRequestSchema,
         output: launchOptionsSchema
      }),
      updateOptions: targetProcedure({
         capability: 'launch-install',
         input: launchRequestBodySchema,
         output: launchOptionsResultSchema
      }),
      preview: targetProcedure({
         capability: 'launch-install',
         input: launchRequestBodySchema,
         output: launchPreviewSchema
      }),
      start: targetProcedure({
         capability: 'launch-install',
         input: launchRequestBodySchema,
         output: launchResultSchema
      })
   },
   { snapshot: launchStateSchema }
);
