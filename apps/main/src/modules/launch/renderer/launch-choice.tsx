import { useEffect, useEffectEvent, useRef } from 'react';

import { useQueries } from '@tanstack/react-query';
import { Cast, ChevronDown, Copy, Loader2, Play } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuRadioGroup,
   DropdownMenuRadioItem,
   DropdownMenuSeparator,
   DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

import { installListQueryOptions } from '@/modules/installs/renderer/queries';
import { LaunchAction } from '@/modules/launch/renderer/launch-controls';
import type { InstallLaunch } from '@/modules/launch/renderer/use-install-launch';
import { useSettings } from '@/modules/settings/renderer/use-settings';
import { demoTargetId, localTargetId, runsOnSteamFrame, type Target } from '@/modules/targets/contract';
import { useTargets } from '@/modules/targets/renderer/use-targets';

type Destination = { target: Target; installId: string; streams: boolean };
type Menu = { destinations: Destination[]; selected: string; onSelect: (targetId: string) => void; onMirror?: () => void };

export type LaunchDestinations = ReturnType<typeof useLaunchDestinations>;

export function useLaunchDestinations(input: { launch: InstallLaunch; installId: string; version: string | null; onMirror?: () => void }) {
   const { launch, installId, version, onMirror } = input;
   const { targets } = useTargets();
   const settings = useSettings();
   const frame = runsOnSteamFrame(targets);
   const here = targets.find((target) => target.id === launch.targetId);
   const pcs =
      launch.targetId === demoTargetId || launch.platform === 'quest' || !version
         ? []
         : targets.filter(
              (target) =>
                 target.id !== demoTargetId &&
                 target.id !== launch.targetId &&
                 target.kind !== 'quest' &&
                 target.status === 'ready' &&
                 target.capabilities.includes('launch-install')
           );
   const listed = useQueries({ queries: pcs.map((pc) => installListQueryOptions(pc.id)) });
   const twins = pcs.flatMap((pc, index) => {
      const install = (listed[index]?.data?.installs ?? []).find((candidate) => candidate.version === version && candidate.status === 'ready');
      return install ? [{ target: pc, installId: install.id, streams: frame && pc.id !== localTargetId }] : [];
   });
   const current: Destination | null = here ? { target: here, installId, streams: frame && here.id !== localTargetId } : null;
   const mirror = twins.some((twin) => twin.target.id === localTargetId) ? undefined : onMirror;

   if (!current || !version || launch.platform === 'quest' || (twins.length === 0 && !current.streams && !mirror)) return null;

   const launchVia = settings.snapshot?.app.launchVia ?? {};
   const chosen = twins.find((twin) => twin.target.id === launchVia[version]) ?? current;
   const menu: Menu = {
      destinations: [current, ...twins],
      selected: chosen.target.id,
      onSelect: (targetId) => void settings.updateApp({ launchVia: { ...launchVia, [version]: targetId } }),
      onMirror: mirror
   };
   return { frame, current, chosen, elsewhere: chosen !== current ? chosen : null, menu };
}

export function LaunchChoice({ launch, destinations }: { launch: InstallLaunch; destinations: LaunchDestinations }) {
   const t = useTranslations('launch.choice');
   const common = useTranslations('common');
   const demo = launch.targetId === demoTargetId;
   const completedId = launch.operation?.status === 'completed' ? launch.operation.id : null;
   const notifiedId = useRef<string | null>(null);
   const notifyStarted = useEffectEvent(() => {
      if (demo) toast.success(t('simulated'));
      else if (destinations && destinations.chosen.target.id !== localTargetId) {
         toast.success(t(destinations.chosen.streams ? 'streamStarted' : 'started', { name: destinations.chosen.target.name }));
      }
   });

   useEffect(() => {
      if (!completedId || notifiedId.current === completedId) return;
      notifiedId.current = completedId;
      notifyStarted();
   }, [completedId]);

   if (!destinations) return <LaunchAction launch={launch} />;
   const { chosen: destination, frame, menu } = destinations;
   const local = destination.target.id === localTargetId;
   const name = destination.target.name;
   const Icon = launch.launching ? Loader2 : destination.streams ? Cast : Play;
   const label = launch.launching
      ? local
         ? t('starting')
         : t('startingOn', { name })
      : destination.streams
        ? t('streamAction')
        : local
          ? frame
             ? t('standaloneAction')
             : t('action')
          : t('on', { name });

   return (
      <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
         {launch.launching ? (
            <Button type="button" variant="outline" size="sm" disabled={launch.starting} onClick={launch.cancel}>
               {common('cancel')}
            </Button>
         ) : null}
         <div className="shadow-primary/20 flex min-w-0 flex-1 shrink-0 rounded-md shadow-lg sm:flex-none">
            <Button
               type="button"
               variant="launch"
               size="lg"
               split="start"
               className="min-w-0 flex-1 sm:min-w-52 sm:flex-none"
               disabled={!launch.canLaunch}
               onClick={launch.launch}
            >
               <Icon />
               <span className="truncate">{label}</span>
            </Button>
            <ChoiceMenu menu={menu} frame={frame} disabled={launch.launching} />
         </div>
      </div>
   );
}

function ChoiceMenu({ menu, frame, disabled }: { menu: Menu; frame: boolean; disabled: boolean }) {
   const t = useTranslations('launch.choice');
   const describe = (destination: Destination) =>
      destination.target.id === localTargetId
         ? frame
            ? t('standalone')
            : t('here')
         : destination.streams
           ? t('stream', { name: destination.target.name })
           : t('on', { name: destination.target.name });

   return (
      <DropdownMenu>
         <DropdownMenuTrigger
            render={<Button type="button" size="lg" split="end" className="cursor-pointer" disabled={disabled} aria-label={t('menu')} />}
         >
            <ChevronDown />
         </DropdownMenuTrigger>
         <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={menu.selected} onValueChange={menu.onSelect}>
               {menu.destinations.map((destination) => {
                  const Icon = destination.streams ? Cast : Play;
                  return (
                     <DropdownMenuRadioItem key={destination.target.id} value={destination.target.id} className="cursor-pointer">
                        <Icon />
                        {describe(destination)}
                     </DropdownMenuRadioItem>
                  );
               })}
            </DropdownMenuRadioGroup>
            {menu.onMirror ? (
               <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="cursor-pointer" onClick={menu.onMirror}>
                     <Copy />
                     {t('copyToFrame')}
                  </DropdownMenuItem>
               </>
            ) : null}
         </DropdownMenuContent>
      </DropdownMenu>
   );
}
