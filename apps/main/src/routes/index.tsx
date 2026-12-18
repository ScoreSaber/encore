import { useState, type ReactNode } from 'react';

import { createFileRoute, Link } from '@tanstack/react-router';
import { Cable, Plus } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { QuestIcon } from '@/components/headset-icons';
import { RefreshButton } from '@/components/refresh-button';
import { Button } from '@/components/ui/button';

import { FrameSetupCard } from '@/modules/install-mirror/renderer/frame-setup-card';
import { useInstalls } from '@/modules/installs/renderer/use-installs';
import { onHeadset, onPhone } from '@/modules/quest/renderer/quest-headset-status';
import { QuestSetupDialog } from '@/modules/quest/renderer/quest-setup';
import { DiagnosticsDialog } from '@/modules/support/renderer/diagnostics-dialog';
import { SupportLinksCard } from '@/modules/support/renderer/support-links-card';
import { SupportLogsCard } from '@/modules/support/renderer/support-logs-card';
import { useSupport } from '@/modules/support/renderer/use-support';
import { demoTargetId } from '@/modules/targets/contract';
import { TargetPicker } from '@/modules/targets/renderer/target-picker';
import { useSelectedTarget } from '@/modules/targets/renderer/use-selected-target';
import { PageBody } from '@/renderer/shell/page-body';
import { SidebarTargets } from '@/renderer/shell/sidebar-targets';

export const Route = createFileRoute('/')({
   component: HomeRoute
});

function HomeRoute() {
   const t = useTranslations('home');
   const common = useTranslations('common');
   const targetLabels = useTranslations('targets');
   const remoteLabels = useTranslations('settings.remote.remotes');
   const quest = useTranslations('quest');
   const [questSetupOpen, setQuestSetupOpen] = useState(false);
   const targetList = useSelectedTarget();
   const targets = targetList.targets;
   const homeTargets = onPhone ? targets.filter((target) => target.id !== demoTargetId && target.capabilities.includes('list-installs')) : targets;
   const homeTargetId = homeTargets.some((target) => target.id === targetList.targetId)
      ? targetList.targetId
      : (homeTargets[0]?.id ?? targetList.targetId);
   const installs = useInstalls(homeTargetId);
   const support = useSupport({ targetId: homeTargetId });
   const remoteTargets = targets.filter((target) => target.kind === 'remote');
   const hasConnectedRemote = remoteTargets.some((target) => target.status === 'ready' && target.capabilities.includes('list-installs'));
   const hasConnectedQuest = targets.some((target) => target.kind === 'quest' && target.status === 'ready');
   const selectedTarget = targets.find((target) => target.id === homeTargetId);
   const showInstallControls = !onPhone || hasConnectedRemote || hasConnectedQuest;
   const showInstallLogs = selectedTarget?.id !== demoTargetId && (selectedTarget?.capabilities.includes('list-installs') ?? false);
   const localQuests = targets.filter((target) => target.kind === 'quest' && target.connection !== 'remote');
   const needsQuestSetup = onHeadset && !localQuests.some((target) => target.status === 'ready');
   const needsRemotePairing = onPhone && targetList.status === 'ready' && remoteTargets.length === 0;

   return (
      <PageBody className="gap-5">
         {needsRemotePairing && localQuests.length === 0 ? null : (
            <section aria-labelledby="home-installs" className="flex flex-col gap-2 sm:hidden">
               <h2 id="home-installs" className="px-1 text-sm font-semibold">
                  {t('installs')}
               </h2>
               <div className="bg-card/60 border-border/70 [&_a]:text-foreground rounded-xl border px-1.5 py-2">
                  <SidebarTargets targetList={targetList} />
               </div>
            </section>
         )}

         <div
            className={showInstallControls ? 'flex flex-wrap items-center justify-between gap-3' : 'hidden sm:flex sm:items-start sm:justify-between'}
         >
            <div className="hidden min-w-0 sm:block">
               <h1 className="text-2xl font-semibold">{t('pageTitle')}</h1>
            </div>
            {showInstallControls ? (
               <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
                  <TargetPicker
                     id="home-target"
                     className="min-w-0 flex-1 sm:w-40 sm:flex-none"
                     label={targetLabels('picker')}
                     targets={homeTargets}
                     status={targetList.status}
                     value={homeTargetId}
                     onChange={targetList.selectTarget}
                  />
                  <RefreshButton
                     className="size-11 shrink-0 sm:size-9"
                     label={common('refresh')}
                     onClick={async () => {
                        await Promise.all([targetList.reload(), installs.reload(), support.reload()]);
                     }}
                  />
               </div>
            ) : null}
         </div>

         {support.notice ? (
            <p className="text-muted-foreground text-sm">
               {t(`notice.${support.notice.code}`)}
               {support.notice.detail ? ` ${support.notice.detail}` : ''}
            </p>
         ) : null}

         {needsRemotePairing ? (
            <SetupCard icon={<Cable />} title={remoteLabels('emptyTitle')} description={remoteLabels('emptyDescription')}>
               <Button size="sm" className="w-full sm:w-auto sm:self-start" nativeButton={false} render={<Link to="/settings/remote" />}>
                  <Plus data-icon="inline-start" />
                  {remoteLabels('add')}
               </Button>
            </SetupCard>
         ) : null}

         <FrameSetupCard />

         {needsQuestSetup ? (
            <SetupCard icon={<QuestIcon />} title={quest('standaloneSetupTitle')} description={quest('standaloneHint')}>
               <Button size="sm" className="w-full sm:w-auto sm:self-start" onClick={() => setQuestSetupOpen(true)}>
                  {quest('setup.local.open')}
               </Button>
            </SetupCard>
         ) : null}

         <div className="flex flex-col">
            <SupportLogsCard support={support} showInstallLogs={showInstallLogs} />
            <SupportLinksCard support={support} />
         </div>

         <DiagnosticsDialog support={support} />
         <QuestSetupDialog open={questSetupOpen} onOpenChange={setQuestSetupOpen} />
      </PageBody>
   );
}

function SetupCard({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
   return (
      <section className="bg-card/60 border-border/70 flex flex-col gap-3 rounded-xl border p-4">
         <div className="flex items-start gap-3">
            <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5">{icon}</div>
            <div className="min-w-0 space-y-1">
               <h2 className="text-sm font-semibold">{title}</h2>
               <p className="text-muted-foreground text-xs leading-relaxed">{description}</p>
            </div>
         </div>
         {children}
      </section>
   );
}
