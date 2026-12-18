import { ClipboardCopy, Save } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

import { LogPreview } from '@/modules/support/renderer/log-preview';
import type { Support } from '@/modules/support/renderer/use-support';
import { useFormatters } from '@/renderer/i18n/formatters';

export function DiagnosticsDialog({ support }: { support: Support }) {
   const t = useTranslations('home.diagnostics');
   const logs = useTranslations('home.logs');
   const common = useTranslations('common');
   const format = useFormatters();
   const state = support.diagnostics;
   const bundle = state.status === 'exporting' || state.status === 'ready' ? state.bundle : null;
   const exporting = state.status === 'exporting';

   return (
      <Dialog
         open={state.status !== 'closed'}
         onOpenChange={(nextOpen) => {
            if (nextOpen || exporting) return;

            support.closeDiagnostics();
         }}
      >
         <DialogContent className="flex h-[85dvh] flex-col overflow-hidden sm:grid sm:h-auto sm:max-w-2xl sm:overflow-y-auto">
            <DialogHeader className="shrink-0">
               <DialogTitle>{t('title')}</DialogTitle>
               <DialogDescription>{t('description')}</DialogDescription>
            </DialogHeader>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 text-sm sm:flex-none">
               {state.status === 'building' ? <p className="text-muted-foreground">{common('loading')}</p> : null}

               {state.status === 'failed' ? <p>{t('failed')}</p> : null}

               {bundle ? (
                  <>
                     <p className="text-muted-foreground shrink-0 text-xs">
                        {t('meta', { name: bundle.fileName, size: format.bytes(bundle.sizeBytes) })}
                     </p>

                     {bundle.logs.map((log) =>
                        log.included ? null : (
                           <p key={log.fileId} className="text-muted-foreground shrink-0 text-xs">
                              {t('logExcluded', {
                                 file: log.fileId,
                                 reason: logs(`issues.${log.issue}`)
                              })}
                           </p>
                        )
                     )}

                     <LogPreview className="min-h-0 flex-1 sm:h-72 sm:flex-none" text={bundle.text} />
                  </>
               ) : null}
            </div>

            <DialogFooter className="shrink-0">
               <Button type="button" variant="outline" disabled={exporting} onClick={support.closeDiagnostics}>
                  {common('cancel')}
               </Button>
               <Button type="button" variant="outline" disabled={!bundle || exporting} onClick={() => void support.exportDiagnostics('clipboard')}>
                  <ClipboardCopy data-icon="inline-start" />
                  {t('copy')}
               </Button>
               <Button type="button" disabled={!bundle || exporting} onClick={() => void support.exportDiagnostics('file')}>
                  <Save data-icon="inline-start" />
                  {t('save')}
               </Button>
            </DialogFooter>
         </DialogContent>
      </Dialog>
   );
}
