import { useCallback, useState } from 'react';

import { createProblem } from '@/lib/errors';
import {
   installCloneOutcomeSchema,
   type InstallActionProblem,
   type InstallActionRequest,
   type InstallClonePreview,
   type InstallDeletePreview,
   type InstallForgetPreview
} from '@/modules/installs/contract';
import { useOperationFlow } from '@/modules/operations/renderer/use-operation-flow';
import { unwrapTarget } from '@/renderer/ipc-result';

type InstallActionReady =
   | { kind: 'delete'; preview: Extract<InstallDeletePreview, { status: 'ok' }> }
   | { kind: 'forget'; preview: Extract<InstallForgetPreview, { status: 'ok' }> }
   | { kind: 'clone'; preview: Extract<InstallClonePreview, { status: 'ok' }> };

const previewFailure = createProblem('installs.manage.preview-failed');
const startFailure = createProblem('installs.manage.start-failed');

export type InstallActions = ReturnType<typeof useInstallActions>;

export function useInstallActions(request: InstallActionRequest) {
   const installs = window.encore.installs;
   const flow = useOperationFlow<InstallActionReady, InstallActionProblem>(request.targetId);
   const { preview, start, submit } = flow;
   const [forgottenKey, setForgottenKey] = useState<string | null>(null);
   const requestKey = `${request.targetId}\0${request.installId}`;
   const completedKind = flow.state.status === 'running' && flow.operation?.status === 'completed' ? flow.state.kind : null;
   const removed = forgottenKey === requestKey || completedKind === 'delete';
   const cloned = completedKind === 'clone' ? installCloneOutcomeSchema.safeParse(flow.operation?.result).data?.installId : undefined;

   const previewDelete = useCallback(
      () =>
         preview(
            'delete',
            async () => {
               const previewed = unwrapTarget(await installs.previewDelete(request));
               return previewed.status === 'ok'
                  ? { status: 'ready', kind: 'delete', preview: previewed }
                  : { status: 'invalid', kind: 'delete', problem: previewed };
            },
            previewFailure
         ),
      [installs, preview, request]
   );

   const previewClone = useCallback(
      () =>
         preview(
            'clone',
            async () => {
               const previewed = unwrapTarget(await installs.previewClone(request));
               return previewed.status === 'ok'
                  ? { status: 'ready', kind: 'clone', preview: previewed }
                  : { status: 'invalid', kind: 'clone', problem: previewed };
            },
            previewFailure
         ),
      [installs, preview, request]
   );

   const previewForget = useCallback(
      () =>
         preview(
            'forget',
            async () => {
               const previewed = unwrapTarget(await installs.previewForget(request));
               return previewed.status === 'ok'
                  ? { status: 'ready', kind: 'forget', preview: previewed }
                  : { status: 'invalid', kind: 'forget', problem: previewed };
            },
            previewFailure
         ),
      [installs, preview, request]
   );

   const confirm = useCallback(
      (ready: InstallActionReady) => {
         if (ready.kind === 'forget') {
            void submit(
               ready,
               () => installs.forget(request),
               startFailure,
               () => setForgottenKey(requestKey)
            );
            return;
         }

         void start(ready, () => (ready.kind === 'clone' ? installs.clone(request) : installs.delete(request)), startFailure);
      },
      [installs, request, requestKey, start, submit]
   );

   const openFolder = useCallback(() => installs.openFolder(request), [installs, request]);

   return { flow, forgetting: flow.state.status === 'submitting', removed, cloned, previewDelete, previewClone, previewForget, confirm, openFolder };
}
