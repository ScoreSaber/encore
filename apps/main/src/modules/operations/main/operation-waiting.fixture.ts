import { vi } from 'vite-plus/test';

import type { OperationId } from '@/modules/operations/contract';
import type { OperationRegistry } from '@/modules/operations/main/operation-registry';
import type { TargetId } from '@/modules/targets/contract';

const polling = { timeout: 10_000, interval: 10 };

export async function waitFor(condition: () => boolean | Promise<boolean>, label: string) {
   await vi.waitUntil(condition, { ...polling, message: `timed out waiting for ${label}` });
}

export function waitForOperation(operations: OperationRegistry, operationId: OperationId, options: { targetId?: TargetId } = {}) {
   return vi.waitUntil(
      () => {
         const snapshots = options.targetId ? operations.listForTarget(options.targetId) : operations.list();
         const snapshot = snapshots.find((candidate) => candidate.id === operationId);
         return snapshot?.completedAt ? snapshot : undefined;
      },
      { ...polling, message: `timed out waiting for operation ${operationId}` }
   );
}
