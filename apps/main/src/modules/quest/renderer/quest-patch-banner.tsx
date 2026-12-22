import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Save, Wrench } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/components/utils';

import { createProblem } from '@/lib/errors';
import { useInstalls } from '@/modules/installs/renderer/use-installs';
import { isOperationTerminalStatus, type OperationSnapshot } from '@/modules/operations/contract';
import { OperationProgress } from '@/modules/operations/renderer/operation-progress';
import { useOperationFlow } from '@/modules/operations/renderer/use-operation-flow';
import { useOperations } from '@/modules/operations/renderer/use-operations';
import { questInstallId } from '@/modules/quest/contract';
import { questStateQueryOptions } from '@/modules/quest/renderer/quest-queries';
import type { TargetId } from '@/modules/targets/contract';
import { unwrapIpc } from '@/renderer/ipc-result';
import { targetKey, targetQuery } from '@/renderer/query/api-query';

export function useQuestPatch(targetId: TargetId, onPatched: () => void) {
   const { operations } = useOperations(targetId);
   const flow = useOperationFlow<{ kind: 'patch' }>(targetId);
   const operation =
      flow.state.status === 'starting' ? null : (flow.operation ?? operations.findLast((candidate) => candidate.kind === 'patch') ?? null);
   const patching = flow.state.status === 'starting' || (operation !== null && !isOperationTerminalStatus(operation.status));
   const error = flow.state.status === 'failed' ? flow.state.error : operation?.status === 'failed' ? (operation.error ?? null) : null;
   const failed = flow.state.status === 'failed' || operation?.status === 'failed';
   const activePatchId = useRef<string | null>(null);
   const notifiedPatchId = useRef<string | null>(null);

   const patched = useEffectEvent(onPatched);

   useEffect(() => {
      activePatchId.current = null;
      notifiedPatchId.current = null;
   }, [targetId]);

   useEffect(() => {
      if (!operation) return;
      if (!isOperationTerminalStatus(operation.status)) {
         activePatchId.current = operation.id;
         return;
      }
      if (operation.status !== 'completed') return;
      const startedOrObservedHere = flow.operation?.id === operation.id || activePatchId.current === operation.id;
      if (startedOrObservedHere && notifiedPatchId.current !== operation.id) {
         notifiedPatchId.current = operation.id;
         patched();
      }
   }, [flow.operation?.id, operation]);

   const start = (version: string) =>
      void flow.start({ kind: 'patch' }, () => window.encore.quest.patch({ targetId, version }), createProblem('quest.patch.start-failed'));

   return { operation, patching, failed, error, start };
}

export function QuestPatchActions({
   targetId,
   installedVersion,
   failed,
   start
}: {
   targetId: TargetId;
   installedVersion: string | null;
   failed: boolean;
   start: (version: string) => void;
}) {
   const t = useTranslations('mods.quest');
   const [selected, setSelected] = useState<string | null>(null);
   const versions = useQuery({
      ...targetQuery(targetKey('quest', targetId, 'getPatchVersions', installedVersion), () => window.encore.quest.getPatchVersions({ targetId })),
      select: unwrapIpc<string[]>
   });

   if (versions.error) {
      return (
         <div className="flex flex-wrap items-center gap-2">
            <p className="text-destructive text-xs">{versions.error.message}</p>
            <Button size="sm" variant="outline" disabled={versions.isFetching} onClick={() => void versions.refetch()}>
               {t('patchRetry')}
            </Button>
         </div>
      );
   }

   const choices = versions.data ?? [];
   const version = selected && choices.includes(selected) ? selected : choices[0];
   const items = choices.map((value) => ({ value, label: value.replace(/_\d+$/, '') }));
   return (
      <div className="flex flex-wrap items-center gap-2">
         {items.length > 1 ? (
            <Select items={items} value={version} onValueChange={setSelected}>
               <SelectTrigger size="sm" aria-label={t('patchVersion')}>
                  <SelectValue />
               </SelectTrigger>
               <SelectContent>
                  <SelectGroup>
                     {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                           {item.label}
                        </SelectItem>
                     ))}
                  </SelectGroup>
               </SelectContent>
            </Select>
         ) : (
            <span className="text-muted-foreground text-xs">{items[0]?.label ?? t('checkingVersions')}</span>
         )}
         <Button type="button" size="sm" disabled={!version} onClick={() => version && start(version)}>
            {t(failed ? 'patchRetry' : 'patchAction')}
         </Button>
         {installedVersion && version && installedVersion !== version ? (
            <p className="text-muted-foreground basis-full text-xs">{t('downgradeWarning', { version: version.replace(/_\d+$/, '') })}</p>
         ) : null}
      </div>
   );
}

export function QuestPatchProgress({ operation }: { operation: OperationSnapshot | null }) {
   const t = useTranslations('mods.quest');

   return (
      <OperationProgress
         percent={Math.min(Math.max(operation?.progress?.percent ?? 0, 0), 100)}
         label={t('patching', { label: operation?.progress?.label ?? '' })}
      />
   );
}

export function QuestPatchBanner({ targetId, onPatched }: { targetId: TargetId; onPatched: () => void }) {
   const t = useTranslations('mods.quest');
   const installs = useInstalls(targetId);
   const game = installs.snapshot?.installs.find((install) => install.id === questInstallId);
   const uninstalled = game?.version === null;
   const state = useQuery(questStateQueryOptions(targetId));
   const { operation, patching, failed, error, start } = useQuestPatch(targetId, onPatched);

   if (state.data?.modded && !patching) return null;

   return (
      <div className="bg-card flex flex-col gap-3 rounded-lg border px-4 py-3">
         {patching ? (
            <QuestPatchProgress operation={operation} />
         ) : (
            <div className="flex flex-wrap items-center gap-3">
               <span className="bg-muted text-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
                  <Wrench className="size-4" />
               </span>
               <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-foreground text-sm font-medium">{t(uninstalled ? 'uninstalled' : 'unpatched')}</p>
                  <p className={cn('text-xs', failed ? 'text-destructive' : 'text-muted-foreground')}>
                     {t(failed ? 'patchFailed' : uninstalled ? 'reinstallWarning' : 'patchWarning')}
                  </p>
               </div>
               {game ? <QuestPatchActions key={targetId} targetId={targetId} installedVersion={game.version} failed={failed} start={start} /> : null}
            </div>
         )}
         {error?.message && !patching ? <p className="text-muted-foreground text-xs break-all">{error.message}</p> : null}
         {state.data?.savedPlayerData && !uninstalled ? (
            <p className="text-muted-foreground flex gap-2 border-t pt-3 text-xs">
               <Save className="size-3.5 shrink-0" />
               <span className="min-w-0">{t('savedPlayerData')}</span>
            </p>
         ) : null}
      </div>
   );
}
