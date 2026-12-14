import { ContextMenu } from '@base-ui/react/context-menu';
import { MoreHorizontal, Search } from 'lucide-react';

import { RefreshButton } from '@/components/refresh-button';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';

export type CollectionMenu = {
   label: string;
   items: React.ReactNode;
   disabled: boolean;
   multiple: boolean;
   onDrop: (files: File[]) => void;
};

export function CollectionArea({ menu, children }: { menu: CollectionMenu | null; children: React.ReactNode }) {
   if (!menu) return children;

   return (
      <ContextMenu.Root disabled={menu.disabled}>
         <ContextMenu.Trigger
            className="flex min-h-0 min-w-0 flex-1 flex-col"
            onDragOver={(event) => {
               if (!event.dataTransfer.types.includes('Files')) return;
               event.preventDefault();
               event.dataTransfer.dropEffect = menu.disabled || (!menu.multiple && event.dataTransfer.items.length > 1) ? 'none' : 'copy';
            }}
            onDrop={(event) => {
               if (!event.dataTransfer.types.includes('Files')) return;
               event.preventDefault();
               const { files } = event.dataTransfer;
               if (!menu.disabled && files.length && (menu.multiple || files.length === 1)) menu.onDrop(Array.from(files));
            }}
         >
            {children}
         </ContextMenu.Trigger>
         <ContextMenu.Portal>
            <ContextMenu.Positioner className="z-50 outline-none" side="right" sideOffset={2} align="start">
               <ContextMenu.Popup className="bg-popover text-popover-foreground min-w-32 rounded-md border p-1 shadow-md outline-none">
                  {menu.items}
               </ContextMenu.Popup>
            </ContextMenu.Positioner>
         </ContextMenu.Portal>
      </ContextMenu.Root>
   );
}

export function CollectionToolbar({
   leading,
   filter,
   note,
   rescan,
   menu,
   action,
   children
}: {
   leading?: React.ReactNode;
   filter: { value: string; label: string; onChange: (value: string) => void };
   note?: string | null;
   rescan: { label: string; busy: boolean; disabled?: boolean; onClick: () => void };
   menu: CollectionMenu | null;
   action?: React.ReactNode;
   children?: React.ReactNode;
}) {
   return (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
         {leading}

         <InputGroup className="h-10 min-w-40 flex-1 sm:h-8">
            <InputGroupInput
               value={filter.value}
               aria-label={filter.label}
               placeholder={filter.label}
               onChange={(event) => filter.onChange(event.target.value)}
            />
            <InputGroupAddon>
               <Search />
            </InputGroupAddon>
            <InputGroupAddon align="inline-end" compact>
               {menu ? (
                  <DropdownMenu>
                     <DropdownMenuTrigger
                        disabled={menu.disabled}
                        render={<Button type="button" variant="ghost" size="icon-sm" aria-label={menu.label} />}
                     >
                        <MoreHorizontal />
                     </DropdownMenuTrigger>
                     <DropdownMenuContent align="end">{menu.items}</DropdownMenuContent>
                  </DropdownMenu>
               ) : null}
               <RefreshButton label={rescan.label} busy={rescan.busy} disabled={rescan.disabled} variant="ghost" onClick={rescan.onClick} />
            </InputGroupAddon>
         </InputGroup>

         {action}

         {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}

         {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
      </div>
   );
}
