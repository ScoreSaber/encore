import { useEffect, useRef, useState } from 'react';

import { useMediaQuery } from '@base-ui/react/unstable-use-media-query';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { FolderSymlink, Home, Menu, Plus, Settings, X } from 'lucide-react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'use-intl';

import { AppLink } from '@/components/app-link';
import { EncoreMark } from '@/components/encore-mark';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerSwipeArea, DrawerTitle } from '@/components/ui/drawer';
import { Separator } from '@/components/ui/separator';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/components/utils';

import { AlphaWarningDialog } from '@/modules/app/renderer/alpha-warning-dialog';
import { appInfoQueryOptions } from '@/modules/app/renderer/app-queries';
import { Onboarding } from '@/modules/app/renderer/onboarding';
import { AddInstallDialog } from '@/modules/downloads/renderer/add-install-dialog';
import { useVersionDownload } from '@/modules/downloads/renderer/use-version-download';
import { ImportInstallDialog } from '@/modules/installs/renderer/import-install-dialog';
import { useInstallImport } from '@/modules/installs/renderer/use-install-import';
import { MapLinkDialog } from '@/modules/maps/renderer/map-link-dialog';
import { ModelLinkDialog } from '@/modules/models/renderer/model-link-dialog';
import { ModRepositoryLinkDialog } from '@/modules/mods/renderer/mod-repository-link-dialog';
import { useRepositorySync } from '@/modules/mods/renderer/use-repository-sync';
import { PlaylistLinkDialog } from '@/modules/playlists/renderer/playlist-link-dialog';
import { QuestSetupDialog } from '@/modules/quest/renderer/quest-setup';
import { SettingsNav, settingsPages } from '@/modules/settings/renderer/settings-nav';
import { useSettings } from '@/modules/settings/renderer/use-settings';
import { DeepLinkLaunchDialog } from '@/modules/shortcuts/renderer/deep-link-launch-dialog';
import { runsOnSteamFrame } from '@/modules/targets/contract';
import { useSelectedTarget } from '@/modules/targets/renderer/use-selected-target';
import { SidebarUpdateButton } from '@/modules/updates/renderer/update-controls';
import { sidebarItemClassName, SidebarTargets } from '@/renderer/shell/sidebar-targets';

const activeSidebarItemClassName = 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground';

export function AppShell({ children }: { children: React.ReactNode }) {
   const t = useTranslations('nav');
   const app = useTranslations('app');
   const common = useTranslations('common');
   const settingsCopy = useTranslations('settings');
   const appInfo = useQuery(appInfoQueryOptions);
   const targetList = useSelectedTarget();
   useRepositorySync();
   const desktop = window.encore.runtime === 'desktop';
   const usesCustomTitleBar = desktop && window.encore.platform === 'win32';
   const supportsLocalBeatSaber = window.encore.platform === 'win32' || window.encore.platform === 'linux';
   const showSharedContent = supportsLocalBeatSaber || targetList.targets.some((target) => target.capabilities.includes('share-content'));
   const downloader = useVersionDownload();
   const importer = useInstallImport();
   const [questSetupOpen, setQuestSetupOpen] = useState(false);
   const narrow = useMediaQuery('(width < 40rem)', { noSsr: true });
   const [drawerOpen, setDrawerOpen] = useState(false);
   const settings = useSettings();
   const onboarding = desktop && settings.snapshot?.app.setup === null;
   const location = useRouterState({ select: (state) => state.location });
   const pathname = location.pathname;
   const settingsIsActive = pathname.startsWith('/settings');
   const activeSettingsPage = settingsPages.find((candidate) => candidate.to === pathname)?.page;
   const appHref = useRef('/');
   const addAfterClose = useRef(false);
   const navigate = useNavigate();

   useEffect(() => {
      if (!settingsIsActive) appHref.current = location.href;
   }, [location.href, settingsIsActive]);

   useEffect(() => {
      setDrawerOpen(false);
   }, [location.href, narrow]);

   const mobileTitle = settingsIsActive
      ? activeSettingsPage
         ? settingsCopy(`pages.${activeSettingsPage}`)
         : settingsCopy('pageTitle')
      : pathname === '/'
        ? t('home')
        : pathname === '/shared'
          ? t('shared')
          : app('name');

   const closeDrawer = () => setDrawerOpen(false);

   const renderNavigation = (inDrawer: boolean) => {
      const onNavigate = inDrawer ? closeDrawer : undefined;

      return (
         <>
            <div className={cn('flex items-center justify-between gap-3', !inDrawer && usesCustomTitleBar && 'window-title-bar')}>
               <div className="flex min-w-0 items-center gap-3">
                  <EncoreMark className="text-primary size-10 shrink-0 sm:size-11" />
                  <div className="min-w-0">
                     <div className="truncate text-sm font-semibold">{app('name')}</div>
                     <div className="flex min-w-0 items-center gap-1.5">
                        <div className="text-muted-foreground min-w-0 truncate text-xs">{appInfo.data?.release.label ?? common('loading')}</div>
                        {desktop ? <SidebarUpdateButton /> : null}
                     </div>
                  </div>
               </div>
               {inDrawer ? (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={common('close')} onClick={closeDrawer}>
                     <X className="size-4" />
                  </Button>
               ) : null}
            </div>

            <Separator className="my-4 sm:my-5" />

            {settingsIsActive ? (
               <SettingsNav
                  pathname={pathname}
                  itemClassName={sidebarItemClassName}
                  onBack={() => void navigate({ href: appHref.current })}
                  onNavigate={onNavigate}
               />
            ) : (
               <nav className="flex min-h-0 flex-1 flex-col" aria-label={t('label')}>
                  <div className="flex flex-col gap-1">
                     <SidebarLink to="/" isActive={pathname === '/'} onNavigate={onNavigate}>
                        <Home className="size-4 shrink-0" />
                        <span className="truncate">{t('home')}</span>
                     </SidebarLink>
                     {showSharedContent ? (
                        <SidebarLink to="/shared" isActive={pathname === '/shared'} onNavigate={onNavigate}>
                           <FolderSymlink className="size-4 shrink-0" />
                           <span className="truncate">{t('shared')}</span>
                        </SidebarLink>
                     ) : null}
                  </div>

                  <Separator className="my-4" />

                  <div className="min-h-0 flex-1 overflow-y-auto">
                     <SidebarTargets targetList={targetList} onNavigate={onNavigate} />
                  </div>

                  <div className="shrink-0">
                     <Separator className="mb-3" />
                     <button
                        type="button"
                        className={cn(sidebarItemClassName, 'mb-1 w-full')}
                        disabled={downloader.step.status !== 'closed' || importer.state.status !== 'idle'}
                        onClick={() => {
                           if (inDrawer) {
                              addAfterClose.current = true;
                              closeDrawer();
                              return;
                           }
                           downloader.openWhere();
                        }}
                     >
                        <Plus className="size-4 shrink-0" />
                        <span className="truncate">{t('add')}</span>
                     </button>
                     <SidebarLink to="/settings" onNavigate={onNavigate}>
                        <Settings className="size-4 shrink-0" />
                        <span className="truncate">{t('settings')}</span>
                     </SidebarLink>
                  </div>
               </nav>
            )}
         </>
      );
   };

   return (
      <>
         {onboarding ? <Onboarding importer={importer} downloader={downloader} /> : null}
         {onboarding || (desktop && settings.loadStatus === 'loading') ? null : (
            <div
               className={cn(
                  'group/shell bg-background text-foreground h-full w-full overflow-hidden',
                  usesCustomTitleBar ? 'flex flex-col sm:grid sm:grid-cols-[15rem_minmax(0,1fr)] sm:grid-rows-[2rem_minmax(0,1fr)]' : 'flex flex-col'
               )}
            >
               {desktop && !runsOnSteamFrame(targetList.targets) ? (
                  <div className={cn('hidden sm:block', usesCustomTitleBar && 'col-start-2 row-start-1 border-b-hairline')}>
                     <header className="window-title-bar bg-background h-8 shrink-0" />
                  </div>
               ) : null}

               <header className="bg-card/85 border-border/80 pt-safe pr-safe pl-safe shrink-0 border-b backdrop-blur-md group-has-[[data-page-header]]/shell:hidden sm:hidden">
                  <div className="flex h-13 items-center gap-2 px-2">
                     <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-10 shrink-0"
                        aria-label={t('menu')}
                        onClick={() => setDrawerOpen(true)}
                     >
                        <Menu className="size-5" />
                     </Button>
                     <div className="flex min-w-0 flex-1 items-center gap-2">
                        <EncoreMark className="text-primary size-6 shrink-0" />
                        <span className="truncate text-base font-semibold tracking-tight">{mobileTitle}</span>
                     </div>
                     {settingsIsActive ? (
                        <Button
                           type="button"
                           variant="ghost"
                           size="icon"
                           className="size-10 shrink-0"
                           aria-label={settingsCopy('back')}
                           onClick={() => void navigate({ href: appHref.current })}
                        >
                           <X className="size-5" />
                        </Button>
                     ) : (
                        <Button
                           variant="ghost"
                           size="icon"
                           className="size-10 shrink-0"
                           aria-label={t('settings')}
                           nativeButton={false}
                           render={<AppLink to="/settings" />}
                        >
                           <Settings className="size-5" />
                        </Button>
                     )}
                  </div>
               </header>

               <div
                  className={cn(
                     usesCustomTitleBar
                        ? 'flex min-h-0 flex-1 flex-col sm:contents'
                        : 'flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[15rem_minmax(0,1fr)] sm:border-t-hairline'
                  )}
               >
                  <aside
                     className={cn(
                        'bg-card/70 relative col-start-1 hidden min-h-0 flex-col border-r px-4 py-5 sm:flex',
                        usesCustomTitleBar ? 'row-span-2 row-start-1' : 'h-full'
                     )}
                  >
                     {usesCustomTitleBar ? <div aria-hidden="true" className="window-title-bar absolute inset-x-0 top-0 h-5" /> : null}
                     {renderNavigation(false)}
                  </aside>

                  <main className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden sm:col-start-2', usesCustomTitleBar && 'sm:row-start-2')}>
                     {children}
                  </main>
               </div>
            </div>
         )}

         <Drawer
            swipeDirection="left"
            open={drawerOpen}
            onOpenChange={(open, details) => {
               if (open && details.reason === 'swipe') flushSync(() => setDrawerOpen(true));
               else setDrawerOpen(open);
            }}
            onOpenChangeComplete={(open) => {
               if (!open && addAfterClose.current) {
                  addAfterClose.current = false;
                  downloader.openWhere();
               }
            }}
         >
            {narrow && !onboarding ? <DrawerSwipeArea className="fixed inset-y-0 left-0 w-4" /> : null}
            <DrawerContent className="w-[min(20rem,84vw)] max-w-none sm:hidden">
               <DrawerTitle className="sr-only">{t('label')}</DrawerTitle>
               <DrawerDescription className="sr-only">{app('name')}</DrawerDescription>
               <div className="bg-card pt-safe-4 pb-safe-4 pl-safe-4 flex min-h-0 flex-1 flex-col pr-4">{renderNavigation(true)}</div>
            </DrawerContent>
         </Drawer>

         <DeepLinkLaunchDialog />
         <MapLinkDialog />
         <ModelLinkDialog />
         <ModRepositoryLinkDialog />
         <PlaylistLinkDialog />
         <AlphaWarningDialog />
         <ImportInstallDialog importer={importer} />
         {importer.dialog}
         <AddInstallDialog downloader={downloader} importer={importer} onQuest={() => setQuestSetupOpen(true)} />
         <QuestSetupDialog open={questSetupOpen} onOpenChange={setQuestSetupOpen} />
         <Toaster richColors closeButton mobileOffset={{ bottom: 'calc(env(safe-area-inset-bottom) + 4rem)' }} />
      </>
   );
}

function SidebarLink({
   to,
   isActive,
   onNavigate,
   children
}: {
   to: '/' | '/shared' | '/settings';
   isActive?: boolean;
   onNavigate?: () => void;
   children: React.ReactNode;
}) {
   return (
      <AppLink
         to={to}
         aria-current={isActive ? 'page' : undefined}
         className={cn(sidebarItemClassName, isActive && activeSidebarItemClassName)}
         onClick={onNavigate}
      >
         {children}
      </AppLink>
   );
}
