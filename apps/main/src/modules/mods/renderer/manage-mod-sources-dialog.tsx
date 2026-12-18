import { useTranslations } from 'use-intl';

import { Dialog, DialogCloseButton, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

import { ModRepositoriesFields } from '@/modules/settings/renderer/mod-repositories-section';

export function ManageModSourcesDialog({
   open,
   onOpenChange,
   onChanged
}: {
   open: boolean;
   onOpenChange: (open: boolean) => void;
   onChanged: () => void;
}) {
   const t = useTranslations('mods.sources.manage');

   return (
      <Dialog open={open} onOpenChange={onOpenChange}>
         <DialogContent className="max-h-[calc(100vh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
            <DialogHeader>
               <DialogTitle>{t('title')}</DialogTitle>
               <DialogDescription>{t('description')}</DialogDescription>
            </DialogHeader>

            {open ? (
               <div className="flex min-h-0 flex-col gap-6 overflow-y-auto pr-2">
                  <ModRepositoriesFields onChanged={onChanged} />
               </div>
            ) : null}

            <DialogFooter>
               <DialogCloseButton onClick={() => onOpenChange(false)} />
            </DialogFooter>
         </DialogContent>
      </Dialog>
   );
}
