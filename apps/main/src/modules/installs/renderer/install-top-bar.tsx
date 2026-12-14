import { ChevronLeft, Copy, RefreshCw } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { AppLink } from '@/components/app-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible } from '@/components/ui/collapsible';

import type { InstallDetail } from '@/modules/installs/contract';
import { InstallColorSwatch, InstallPlatformIcon } from '@/modules/installs/renderer/install-identity';
import { InstallProblemRow, InstallStatusBadge } from '@/modules/installs/renderer/install-labels';
import { LaunchChoice, type LaunchDestinations } from '@/modules/launch/renderer/launch-choice';
import {
   LaunchAdvanced,
   LaunchAdvancedTrigger,
   LaunchNotices,
   LaunchOptions,
   LaunchProgress,
   LaunchProton,
   useLaunchButtons
} from '@/modules/launch/renderer/launch-controls';
import type { InstallLaunch } from '@/modules/launch/renderer/use-install-launch';
import { demoTargetId } from '@/modules/targets/contract';

export function InstallTopBar({
   detail,
   quest,
   launch,
   destinations,
   onEdit,
   onSync,
   copyHint,
   actions,
   summary,
   tabs
}: {
   detail: InstallDetail;
   quest: boolean;
   launch: InstallLaunch;
   destinations: LaunchDestinations;
   onEdit?: () => void;
   onSync?: { label: string; onSelect: () => void };
   copyHint?: { onCopy: () => void; onDismiss: () => void };
   actions: React.ReactNode;
   summary?: string;
   tabs: React.ReactNode;
}) {
   const t = useTranslations('installs.manage.edit');
   const targets = useTranslations('targets');
   const launchCopy = useTranslations('launch.choice');
   const copyCopy = useTranslations('installs.mirror');
   const common = useTranslations('common');
   const buttons = useLaunchButtons(launch, detail.version);
   const elsewhere = destinations?.elsewhere ?? null;

   return (
      <div data-page-header className="px-gutter pt-safe-2 relative flex shrink-0 flex-col gap-3 border-b pb-3 sm:px-8 sm:pt-4 sm:pb-1.5">
         <Collapsible>
            <div className="flex flex-col gap-3">
               <div className="flex items-center gap-2 sm:gap-3">
                  <Button
                     variant="ghost"
                     size="icon"
                     className="-ml-2.5 size-10 shrink-0 sm:hidden"
                     aria-label={common('back')}
                     nativeButton={false}
                     render={<AppLink to="/" />}
                  >
                     <ChevronLeft className="size-5" />
                  </Button>
                  <div className="flex min-w-0 flex-1 flex-col">
                     <div className="flex min-w-0 items-center gap-2">
                        {onEdit ? (
                           <InstallColorSwatch color={detail.color} label={t('changeColor')} onClick={onEdit} />
                        ) : (
                           <InstallColorSwatch color={detail.color} />
                        )}
                        <InstallPlatformIcon store={detail.store} quest={quest} />
                        <h1 className="min-w-0 text-lg leading-tight font-semibold">
                           {onEdit ? (
                              <button
                                 type="button"
                                 className="block max-w-full cursor-pointer truncate text-left"
                                 aria-label={t('title')}
                                 onClick={onEdit}
                              >
                                 {detail.name}
                              </button>
                           ) : (
                              <span className="block truncate">{detail.name}</span>
                           )}
                        </h1>
                        <InstallStatusBadge install={detail} />
                        {launch.targetId === demoTargetId ? (
                           <Badge size="sm" variant="secondary">
                              {targets('demo')}
                           </Badge>
                        ) : null}
                     </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                     {launch.platform !== 'quest' ? <LaunchAdvancedTrigger /> : null}
                     {onSync ? (
                        <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={onSync.onSelect}>
                           <RefreshCw data-icon="inline-start" />
                           {onSync.label}
                        </Button>
                     ) : null}
                     {actions}
                  </div>
               </div>

               <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                  <div className="flex min-h-8 w-full min-w-0 [scrollbar-width:none] flex-nowrap items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-1 sm:flex-wrap sm:gap-2 sm:overflow-visible [&::-webkit-scrollbar]:hidden">
                     {summary ? (
                        <span className="text-muted-foreground truncate text-sm">{summary}</span>
                     ) : (
                        <>
                           {elsewhere ? (
                              <span className="text-muted-foreground shrink-0 text-xs font-medium">
                                 {launchCopy('optionsOn', { name: elsewhere.target.name })}
                              </span>
                           ) : null}
                           <LaunchOptions launch={launch} buttons={buttons} />
                        </>
                     )}
                  </div>

                  <LaunchChoice launch={launch} destinations={destinations} />
               </div>

               {launch.platform !== 'quest' ? <LaunchAdvanced launch={launch} hidden={buttons.hidden} /> : null}
            </div>
         </Collapsible>

         {copyHint ? (
            <div className="bg-primary/5 border-primary/30 flex flex-col gap-2 rounded-lg border p-3 text-sm sm:flex-row sm:items-center">
               <p className="min-w-0 flex-1">{copyCopy('hint', { version: detail.version ?? detail.name })}</p>
               <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="menu" size="sm" onClick={copyHint.onDismiss}>
                     {common('notNow')}
                  </Button>
                  <Button type="button" size="sm" onClick={copyHint.onCopy}>
                     <Copy data-icon="inline-start" />
                     {copyCopy('toFrame')}
                  </Button>
               </div>
            </div>
         ) : null}
         <LaunchProton launch={launch} when="missing" />
         <LaunchNotices launch={launch} />
         {detail.problem ? <InstallProblemRow problem={detail.problem} /> : null}

         {tabs}
         <LaunchProgress launch={launch} />
      </div>
   );
}
