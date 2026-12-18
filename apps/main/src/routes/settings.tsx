import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { AlertTriangle, Check } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { RefreshButton } from '@/components/refresh-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/utils';

import { SettingsLoading } from '@/modules/settings/renderer/settings-layout';
import { settingsPages } from '@/modules/settings/renderer/settings-nav';
import { useSettings } from '@/modules/settings/renderer/use-settings';
import { useTargets } from '@/modules/targets/renderer/use-targets';
import { PageBody } from '@/renderer/shell/page-body';

export const Route = createFileRoute('/settings')({
   beforeLoad: ({ location }) => {
      if (location.pathname === '/settings') throw redirect({ to: '/settings/general', replace: true });
   },
   component: SettingsLayout
});

function SettingsLayout() {
   const t = useTranslations('settings');
   const common = useTranslations('common');
   const settings = useSettings();
   const { targets } = useTargets();
   const pathname = useRouterState({ select: (state) => state.location.pathname });
   const visiblePages = settingsPages.filter((candidate) => candidate.visible?.(targets) ?? true);
   const page = visiblePages.find((candidate) => candidate.to === pathname)?.page;
   const snapshot = settings.snapshot;

   return (
      <PageBody className="max-w-4xl gap-5 sm:gap-8">
         <h1 className="hidden text-2xl font-semibold sm:block">{page ? t(`pages.${page}`) : t('pageTitle')}</h1>

         <nav aria-label={t('pageTitle')} className="grid w-full grid-cols-2 gap-2 sm:hidden">
            {visiblePages.map(({ to, page: itemPage, icon: Icon }) => {
               const active = pathname === to;
               return (
                  <Link
                     key={itemPage}
                     to={to}
                     aria-current={active ? 'page' : undefined}
                     className={cn(
                        'inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors last:odd:col-span-2',
                        active
                           ? 'bg-primary text-primary-foreground border-transparent'
                           : 'bg-card/60 text-muted-foreground border-border/70 hover:text-foreground'
                     )}
                  >
                     <Icon className="size-4 shrink-0" />
                     <span className="truncate">{t(`pages.${itemPage}`)}</span>
                  </Link>
               );
            })}
         </nav>

         {settings.loadStatus === 'error' ? (
            <Alert variant="destructive">
               <AlertTriangle />
               <AlertTitle>{t('loadError.title')}</AlertTitle>
               <AlertDescription>
                  <p>{settings.loadError ?? t('loadError.description')}</p>
                  <RefreshButton className="mt-3" label={common('retry')} onClick={settings.reload} />
               </AlertDescription>
            </Alert>
         ) : null}

         {snapshot?.problem ? (
            <Alert variant="warning">
               <AlertTriangle />
               <AlertTitle>{t('recovery.title')}</AlertTitle>
               <AlertDescription>
                  <p>{t('recovery.description', { path: snapshot.problem.path })}</p>
                  <Button className="mt-3" variant="outline" size="sm" disabled={settings.saving} onClick={() => void settings.updateApp({})}>
                     <Check data-icon="inline-start" />
                     {t('recovery.action')}
                  </Button>
               </AlertDescription>
            </Alert>
         ) : null}

         {settings.writeError ? (
            <Alert variant="destructive">
               <AlertTriangle />
               <AlertTitle>{t('writeError.title')}</AlertTitle>
               <AlertDescription>{settings.writeError.message}</AlertDescription>
            </Alert>
         ) : null}

         {snapshot ? <Outlet /> : settings.loadStatus === 'loading' ? <SettingsLoading /> : null}
      </PageBody>
   );
}
