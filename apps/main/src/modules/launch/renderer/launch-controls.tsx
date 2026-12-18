import { useState } from 'react';

import {
   Bug,
   ChevronDown,
   ChevronRight,
   ChevronUp,
   Cpu,
   Eye,
   EyeOff,
   Loader2,
   MemoryStick,
   Monitor,
   Play,
   ScrollText,
   Settings2,
   ShieldCheck,
   SkipForward,
   SlidersHorizontal,
   SquarePen
} from 'lucide-react';
import { useTranslations } from 'use-intl';

import { RiftIcon } from '@/components/headset-icons';
import { WarningLine } from '@/components/state/state-panel';
import { PathText } from '@/components/text/path-text';
import { Button } from '@/components/ui/button';
import { CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { formatLaunchArgs, launchFlagsFor, type ReadyLaunchPreview } from '@/modules/launch/contract';
import { ProtonFolderField } from '@/modules/launch/renderer/proton-folder-field';
import type { InstallLaunch } from '@/modules/launch/renderer/use-install-launch';
import { createDefaultLaunchButtons, type AppSettings } from '@/modules/settings/contract';
import { useSettings } from '@/modules/settings/renderer/use-settings';
import { demoTargetId } from '@/modules/targets/contract';

const optionIcons = {
   'oculus-mode': RiftIcon,
   fpfc: Monitor,
   debug: Bug,
   'skip-steam': SkipForward,
   editor: SquarePen,
   'proton-logs': ScrollText,
   'emulate-x64': Cpu,
   'foveated-rendering': Eye,
   'run-as-admin': ShieldCheck,
   'close-encore': MemoryStick
};

type LaunchButton = keyof typeof optionIcons;
const defaultButtons = createDefaultLaunchButtons();
const launchOptionOrder: LaunchButton[] = [
   'editor',
   'oculus-mode',
   'skip-steam',
   'fpfc',
   'run-as-admin',
   'close-encore',
   'debug',
   'proton-logs',
   'foveated-rendering',
   'emulate-x64'
];

export function LaunchAction({ launch }: { launch: InstallLaunch }) {
   const t = useTranslations('launch');
   const common = useTranslations('common');
   if (launch.platform === 'quest' && launch.gameRunning) {
      return (
         <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" disabled={launch.stopping} onClick={launch.stop}>
            {launch.stopping ? t('stopping') : t('stop')}
         </Button>
      );
   }

   return (
      <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
         {launch.launching ? (
            <Button type="button" variant="outline" size="sm" disabled={launch.starting} onClick={launch.cancel}>
               {common('cancel')}
            </Button>
         ) : null}

         <Button
            type="button"
            variant="launch-glow"
            size="lg"
            className="min-w-0 flex-1 sm:min-w-52 sm:flex-none"
            disabled={!launch.canLaunch}
            onClick={launch.launch}
         >
            {launch.launching ? <Loader2 /> : <Play />}
            {launch.launching ? t('result.starting') : launch.targetId === demoTargetId ? t('choice.simulate') : t('start')}
         </Button>
      </div>
   );
}

export function LaunchProgress({ launch }: { launch: InstallLaunch }) {
   const t = useTranslations('launch.progress');
   if (!launch.launching) return null;

   const progress = launch.operation?.progress;
   const percent = Math.min(Math.max(progress?.percent ?? 0, 0), 100);
   const phase = progress?.phase;
   const status =
      phase === 'arm64-download' || phase === 'arm64-runtime' || phase === 'startingSteam' || phase === 'startingOculus'
         ? t(phase, { percent })
         : null;

   const progressStyle: React.CSSProperties & { '--progress': string } = { '--progress': `${percent}%` };

   return (
      <>
         {status ? <p className="text-muted-foreground text-center text-xs">{status}</p> : null}
         <span aria-hidden className="bg-primary/20 absolute inset-x-0 bottom-0 h-0.5">
            <span className="bg-primary transition-width w-progress block h-full duration-300" style={progressStyle} />
         </span>
      </>
   );
}

export function useLaunchButtons(launch: InstallLaunch, version: string | null) {
   const settings = useSettings();
   const [demoButtons, setDemoButtons] = useState(defaultButtons);
   const demo = launch.targetId === demoTargetId;
   const layout = demo ? demoButtons : (settings.snapshot?.app.launchButtons ?? defaultButtons);
   const order = [...new Set([...layout.order, ...launchOptionOrder])];
   const supportedFlags = launchFlagsFor(launch.platform, launch.steamFrame, version);
   const options = order.filter((option) => {
      if (option === 'run-as-admin') return launch.platform === 'windows';
      if (option === 'close-encore') return launch.platform === 'windows' || launch.platform === 'linux';
      return supportedFlags.includes(option);
   });

   function save(launchButtons: AppSettings['launchButtons']) {
      if (demo) setDemoButtons(launchButtons);
      else void settings.updateApp({ launchButtons });
   }

   return {
      options,
      hidden: options.filter((option) => layout.hidden.includes(option)),
      toggle(option: LaunchButton) {
         const hidden = layout.hidden.includes(option) ? layout.hidden.filter((id) => id !== option) : [...layout.hidden, option];
         save({ ...layout, hidden });
      },
      move(option: LaunchButton, neighbour: LaunchButton | undefined) {
         if (!neighbour) return;
         save({ ...layout, order: order.with(order.indexOf(option), neighbour).with(order.indexOf(neighbour), option) });
      },
      reset: () => save(defaultButtons)
   };
}

export function LaunchOptions({ launch, buttons }: { launch: InstallLaunch; buttons: ReturnType<typeof useLaunchButtons> }) {
   const t = useTranslations('launch');
   if (!buttons.options.length) return null;

   return (
      <>
         <Popover>
            <Tooltip>
               <TooltipTrigger render={<PopoverTrigger render={<Button variant="menu" size="icon-sm" aria-label={t('buttons.edit')} />} />}>
                  <Settings2 />
               </TooltipTrigger>
               <TooltipContent>{t('buttons.edit')}</TooltipContent>
            </Tooltip>
            <PopoverContent align="start" className="max-h-(--available-height) overflow-y-auto" aria-label={t('buttons.edit')}>
               <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium">{t('buttons.title')}</span>
                  <Button variant="menu" size="xs" onClick={buttons.reset}>
                     {t('buttons.reset')}
                  </Button>
               </div>
               {buttons.options.map((option, index) => {
                  const name = t(`flags.${option}.label`);
                  const hidden = buttons.hidden.includes(option);
                  const previous = buttons.options[index - 1];
                  const next = buttons.options[index + 1];
                  return (
                     <div key={option} className="flex items-center gap-1">
                        <Button
                           variant={hidden ? 'menu' : 'ghost'}
                           size="sm"
                           className="min-w-0 flex-1 justify-start"
                           aria-label={t(hidden ? 'buttons.show' : 'buttons.hide', { name })}
                           onClick={() => buttons.toggle(option)}
                        >
                           {hidden ? <EyeOff /> : <Eye />}
                           <span className="truncate">{name}</span>
                        </Button>
                        <Button
                           variant="menu"
                           size="icon-sm"
                           aria-label={t('buttons.up', { name })}
                           disabled={!previous}
                           onClick={() => buttons.move(option, previous)}
                        >
                           <ChevronUp />
                        </Button>
                        <Button
                           variant="menu"
                           size="icon-sm"
                           aria-label={t('buttons.down', { name })}
                           disabled={!next}
                           onClick={() => buttons.move(option, next)}
                        >
                           <ChevronDown />
                        </Button>
                     </div>
                  );
               })}
            </PopoverContent>
         </Popover>
         {buttons.options.map((option) => (buttons.hidden.includes(option) ? null : <LaunchOption key={option} option={option} launch={launch} />))}
      </>
   );
}

export function LaunchAdvancedTrigger() {
   const t = useTranslations('launch');

   return (
      <CollapsibleTrigger render={<Button type="button" variant="menu" size="sm" className="group" />}>
         <ChevronRight className="transition-transform group-data-panel-open:rotate-90 max-sm:hidden" />
         <SlidersHorizontal className="group-data-panel-open:text-primary size-4.5 sm:hidden" />
         <span className="max-sm:sr-only">{t('advanced')}</span>
      </CollapsibleTrigger>
   );
}

export function LaunchAdvanced({ launch, hidden }: { launch: InstallLaunch; hidden: LaunchButton[] }) {
   const t = useTranslations('launch');
   const disabled = launch.launching || !launch.ready;

   return (
      <CollapsibleContent>
         <div className="flex flex-col gap-3 pb-1">
            {hidden.length > 0 ? (
               <div className="flex flex-wrap gap-2">
                  {hidden.map((option) => (
                     <LaunchOption key={option} option={option} launch={launch} />
                  ))}
               </div>
            ) : null}
            <LaunchProton launch={launch} when="ready" />
            <div className="flex flex-col gap-1.5">
               <Label htmlFor="launch-line" size="sm">
                  {t('line.label')}
               </Label>
               <Input
                  id="launch-line"
                  variant="code"
                  className="max-w-xl"
                  value={launch.launchLine}
                  disabled={disabled}
                  placeholder={t(launch.platform === 'linux' ? 'line.placeholderLinux' : 'line.placeholder')}
                  onChange={(event) => launch.setLaunchLine(event.target.value)}
               />
            </div>

            {launch.preview ? <LaunchCommand preview={launch.preview} /> : null}
         </div>
      </CollapsibleContent>
   );
}

export function LaunchProton({ launch, when }: { launch: InstallLaunch; when: 'missing' | 'ready' }) {
   if (launch.platform !== 'linux' || !launch.localTarget) return null;

   return <ProtonFolderField className="px-0 sm:px-0" when={when} disabled={launch.launching} onChange={launch.recheck} />;
}

export function LaunchNotices({ launch }: { launch: InstallLaunch }) {
   const t = useTranslations('launch');
   const problems = useTranslations('problems.launch');
   const { previewFailure, failure, optionsFailure } = launch;
   const unavailable = launch.unavailable?.issue === 'proton-not-set' && launch.localTarget ? null : launch.unavailable;
   const problem = unavailable
      ? { text: problems(unavailable.issue), detail: unavailable.detail }
      : previewFailure
        ? { text: problems('inspect-failed'), detail: previewFailure }
        : failure
          ? { text: t('result.failed'), detail: failure }
          : optionsFailure
            ? { text: t('optionsFailed'), detail: optionsFailure }
            : null;
   const warnings = launch.preview?.warnings ?? [];

   if (!problem && warnings.length === 0) return null;

   return (
      <ul className="flex flex-col gap-1 pb-0.5 text-xs">
         {problem ? (
            <WarningLine as="li" tone="destructive" iconClassName="mt-0.5 size-3.5">
               {problem.text}
               {problem.detail ? <span className="text-muted-foreground"> {problem.detail}</span> : null}
            </WarningLine>
         ) : null}

         {warnings.map((warning) => (
            <WarningLine key={warning} as="li" tone="warning" iconClassName="mt-0.5 size-3.5">
               {t(`warnings.${warning}`)}
            </WarningLine>
         ))}
      </ul>
   );
}

function LaunchOption({ option, launch }: { option: LaunchButton; launch: InstallLaunch }) {
   const t = useTranslations('launch');
   const Icon = optionIcons[option];

   return (
      <Tooltip>
         <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
            <Toggle
               variant="accent"
               size="xs"
               pressed={
                  option === 'run-as-admin'
                     ? launch.options.runAsAdmin
                     : option === 'close-encore'
                       ? launch.options.closeEncore
                       : launch.options.flags.includes(option)
               }
               disabled={launch.launching || !launch.ready}
               onPressedChange={(pressed) =>
                  option === 'run-as-admin'
                     ? launch.setRunAsAdmin(pressed)
                     : option === 'close-encore'
                       ? launch.setCloseEncore(pressed)
                       : launch.toggleFlag(option, pressed)
               }
            >
               <Icon />
               {t(`flags.${option}.label`)}
            </Toggle>
         </TooltipTrigger>
         <TooltipContent className="max-w-64">{t(`flags.${option}.description`)}</TooltipContent>
      </Tooltip>
   );
}

function LaunchCommand({ preview }: { preview: ReadyLaunchPreview }) {
   const t = useTranslations('launch');

   return (
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5 rounded-md border px-3 py-2.5 text-xs">
         <CommandRow label={t('preview.executable')} value={preview.executablePath} />
         <CommandRow label={t('preview.workingDirectory')} value={preview.workingDirectory} />
         {Object.keys(preview.options.environment).length > 0 ? (
            <CommandRow
               label={t('preview.environment')}
               value={formatLaunchArgs(Object.entries(preview.options.environment).map(([name, value]) => `${name}=${value}`))}
            />
         ) : null}
         <CommandRow label={t('preview.args')} value={preview.args.length > 0 ? formatLaunchArgs(preview.args) : t('preview.noArgs')} />

         {preview.proton ? (
            <>
               {preview.options.wrapper.length > 0 ? (
                  <CommandRow label={t('preview.wrapperCommand')} value={formatLaunchArgs(preview.options.wrapper)} />
               ) : null}
               <CommandRow label={t('preview.proton')} value={preview.proton.protonBinaryPath} />
               <CommandRow label={t('preview.compatData')} value={preview.proton.compatDataPath} />
               {preview.proton.logPath ? <CommandRow label={t('preview.protonLogs')} value={preview.proton.logPath} /> : null}
               {preview.proton.flatpakHost || preview.proton.steamRunWrapper ? (
                  <CommandRow
                     label={t('preview.wrapper')}
                     value={
                        preview.proton.flatpakHost
                           ? t(preview.proton.steamRunWrapper ? 'preview.flatpakSteamRun' : 'preview.flatpakHost')
                           : t('preview.steamRun')
                     }
                  />
               ) : null}
            </>
         ) : null}
      </dl>
   );
}

function CommandRow({ label, value }: { label: string; value: string }) {
   return (
      <>
         <dt className="text-muted-foreground whitespace-nowrap">{label}</dt>
         <dd className="min-w-0 font-mono break-words">
            <PathText value={value} />
         </dd>
      </>
   );
}
