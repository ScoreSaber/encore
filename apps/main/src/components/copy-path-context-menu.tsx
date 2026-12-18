import type { ReactElement } from 'react';

import { ContextMenu } from '@base-ui/react/context-menu';
import { ClipboardCopy } from 'lucide-react';
import { useTranslations } from 'use-intl';

type PathType = 'path' | 'url';
type CopyPathContextMenuProps = {
   children: ReactElement;
   pathType: PathType;
   value: string;
};

export function CopyPathContextMenu({ children, pathType, value }: CopyPathContextMenuProps) {
   const t = useTranslations('common');

   return (
      <ContextMenu.Root>
         <ContextMenu.Trigger render={children} />
         <ContextMenu.Portal>
            <ContextMenu.Positioner className="z-50 outline-none" side="right" sideOffset={2} align="start">
               <ContextMenu.Popup className="bg-popover text-popover-foreground z-50 min-w-32 rounded-md border p-1 shadow-md outline-none">
                  <ContextMenu.Item
                     className="focus:bg-accent focus:text-accent-foreground flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none"
                     onClick={() => void window.encore.app.copyText({ text: value })}
                  >
                     <ClipboardCopy className="size-4 shrink-0" />
                     {t(pathType === 'path' ? 'copyPath' : 'copyUrl')}
                  </ContextMenu.Item>
               </ContextMenu.Popup>
            </ContextMenu.Positioner>
         </ContextMenu.Portal>
      </ContextMenu.Root>
   );
}
