import { createContext, useContext, useState, useRef, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

import { useMediaQuery } from '@base-ui/react/unstable-use-media-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslations } from 'use-intl';

import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/components/utils';

const MasterDetailContext = createContext<{
   stacked: boolean;
   detailOpen: boolean;
   setDetailOpen: (open: boolean) => void;
}>({
   stacked: false,
   detailOpen: false,
   setDetailOpen: () => undefined
});

function MasterDetail({ className, ...props }: ComponentProps<'div'>) {
   const stacked = useMediaQuery('(width < 48rem)', { noSsr: true });
   const [detailOpen, setDetailOpen] = useState(false);

   return (
      <MasterDetailContext.Provider
         value={{
            stacked,
            detailOpen: stacked && detailOpen,
            setDetailOpen
         }}
      >
         <div
            data-slot="master-detail"
            className={cn(
               'grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-lg border md:grid-cols-[minmax(18rem,0.92fr)_minmax(20rem,1.08fr)]',
               className
            )}
            {...props}
         />
      </MasterDetailContext.Provider>
   );
}

type MasterDetailListProps = Omit<ComponentProps<typeof ScrollArea>, 'onSelect'> & {
   itemIds: string[];
   selectedId: string | null;
   onSelect: (id: string) => void;
   scrollToIndex?: (index: number) => void;
};

function MasterDetailList({ className, itemIds, selectedId, onSelect, scrollToIndex, children, ...props }: MasterDetailListProps) {
   const listRef = useRef<HTMLDivElement>(null);

   const move = (event: KeyboardEvent<HTMLDivElement>, step: number) => {
      if (itemIds.length === 0) return;

      event.preventDefault();
      const current = selectedId === null ? -1 : itemIds.indexOf(selectedId);
      const nextIndex = Math.min(Math.max(current + step, 0), itemIds.length - 1);
      const next = itemIds[nextIndex];
      if (next === undefined) return;

      onSelect(next);
      if (scrollToIndex) scrollToIndex(nextIndex);
      else listRef.current?.querySelector(`[data-item-id="${CSS.escape(next)}"]`)?.scrollIntoView({ block: 'nearest' });
   };

   return (
      <ScrollArea
         ref={listRef}
         data-slot="master-detail-list"
         role="listbox"
         tabIndex={0}
         aria-activedescendant={selectedId === null ? undefined : `master-detail-row-${selectedId}`}
         contentClassName="block! w-full! min-w-0!"
         className={cn(
            'min-h-0 min-w-0 md:border-r outline-none [&>[data-slot=scroll-area-scrollbar]]:z-20 [&>[data-slot=scroll-area-scrollbar]]:w-2 [&>[data-slot=scroll-area-scrollbar]]:border-l-0 [&>[data-slot=scroll-area-scrollbar]]:bg-transparent [&>[data-slot=scroll-area-scrollbar]]:p-0.5',
            className
         )}
         onKeyDown={(event) => {
            if (event.key === 'ArrowDown') move(event, 1);
            if (event.key === 'ArrowUp') move(event, -1);
         }}
         {...props}
      >
         {children}
      </ScrollArea>
   );
}

type VirtualListStyle = CSSProperties & {
   '--master-detail-height': string;
   '--master-detail-row-transform'?: string;
};

function VirtualMasterDetailList<Item>({
   items,
   getItemId,
   estimateSize,
   header,
   children,
   ...props
}: Omit<MasterDetailListProps, 'children' | 'itemIds' | 'scrollToIndex' | 'viewportRef'> & {
   items: Item[];
   getItemId: (item: Item) => string;
   estimateSize: number;
   header?: ReactNode;
   children: (item: Item) => ReactNode;
}) {
   const viewport = useRef<HTMLDivElement>(null);
   const itemIds = items.map(getItemId);
   const virtualizer = useVirtualizer({
      count: items.length,
      getScrollElement: () => viewport.current,
      estimateSize: () => estimateSize,
      overscan: 12
   });
   const listStyle: VirtualListStyle = { '--master-detail-height': `${virtualizer.getTotalSize()}px` };

   return (
      <MasterDetailList {...props} viewportRef={viewport} itemIds={itemIds} scrollToIndex={virtualizer.scrollToIndex}>
         {header}
         <div className="relative h-(--master-detail-height) w-full" style={listStyle}>
            {virtualizer.getVirtualItems().map((row) => {
               const item = items[row.index];
               if (!item) return null;
               const rowStyle: VirtualListStyle = {
                  '--master-detail-height': `${row.size}px`,
                  '--master-detail-row-transform': `translateY(${row.start}px)`
               };

               return (
                  <div
                     key={getItemId(item)}
                     className="absolute top-0 left-0 h-(--master-detail-height) w-full transform-(--master-detail-row-transform)"
                     style={rowStyle}
                  >
                     {children(item)}
                  </div>
               );
            })}
         </div>
      </MasterDetailList>
   );
}

function MasterDetailRow({
   id,
   className,
   'aria-selected': selected,
   onClick,
   ...props
}: ComponentProps<'div'> & { id: string; 'aria-selected': boolean }) {
   const { stacked, detailOpen, setDetailOpen } = useContext(MasterDetailContext);

   return (
      <div
         data-slot="master-detail-row"
         data-item-id={id}
         id={`master-detail-row-${id}`}
         role="option"
         aria-selected={stacked ? detailOpen && selected : selected}
         className={cn(
            'flex min-h-11 min-w-0 items-center gap-3 border-b px-3 py-2 text-sm md:min-h-10',
            'aria-selected:bg-accent aria-selected:text-accent-foreground hover:bg-accent/50 cursor-default',
            className
         )}
         onClick={(event) => {
            onClick?.(event);
            if (stacked && !event.defaultPrevented) setDetailOpen(true);
         }}
         {...props}
      />
   );
}

function MasterDetailPane({ className, children, ...props }: ComponentProps<'div'>) {
   const common = useTranslations('common');
   const { stacked, detailOpen, setDetailOpen } = useContext(MasterDetailContext);

   if (stacked) {
      return (
         <Drawer open={detailOpen} onOpenChange={setDetailOpen}>
            <DrawerContent className="bg-card h-[60dvh] w-full max-w-none overflow-hidden shadow-2xl">
               <DrawerTitle className="sr-only">{common('more')}</DrawerTitle>
               <DrawerClose />
               <div data-slot="master-detail-pane" className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto pb-safe-4', className)} {...props}>
                  {children}
               </div>
            </DrawerContent>
         </Drawer>
      );
   }

   return (
      <ScrollArea
         data-slot="master-detail-pane"
         contentClassName="block! h-full! w-full! min-w-0!"
         className={cn(
            'bg-card min-h-0 min-w-0 [&>[data-slot=scroll-area-scrollbar]]:w-2 [&>[data-slot=scroll-area-scrollbar]]:border-l-0 [&>[data-slot=scroll-area-scrollbar]]:bg-transparent [&>[data-slot=scroll-area-scrollbar]]:p-0.5',
            className
         )}
      >
         <div className="flex h-full min-w-0 flex-col" {...props}>
            {children}
         </div>
      </ScrollArea>
   );
}

export { MasterDetail, MasterDetailList, MasterDetailPane, MasterDetailRow, VirtualMasterDetailList };
