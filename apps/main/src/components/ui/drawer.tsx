import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer';
import { XIcon } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { cn, type ClassNameProps } from '@/components/utils';

const Drawer = DrawerPrimitive.Root;
const DrawerSwipeArea = DrawerPrimitive.SwipeArea;
const DrawerTitle = DrawerPrimitive.Title;
const DrawerDescription = DrawerPrimitive.Description;

function DrawerClose() {
   const common = useTranslations('common');
   return (
      <DrawerPrimitive.Close
         data-slot="drawer-close"
         aria-label={common('close')}
         className="absolute top-3 right-3 z-10 flex size-8 items-center justify-center rounded-md opacity-70 transition-opacity outline-none hover:opacity-100 disabled:pointer-events-none"
      >
         <XIcon className="size-4" />
      </DrawerPrimitive.Close>
   );
}

function DrawerContent({ className, children, ...props }: ClassNameProps<DrawerPrimitive.Popup.Props>) {
   return (
      <DrawerPrimitive.Portal>
         <DrawerPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:transition-none" />
         <DrawerPrimitive.Viewport className="fixed inset-0 z-50">
            <DrawerPrimitive.Popup
               data-slot="drawer-content"
               className={cn(
                  'group/drawer bg-background absolute flex flex-col outline-none transition-transform duration-300 data-swiping:transition-none',
                  'data-[swipe-direction=down]:inset-x-0 data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:max-h-[calc(100dvh-env(safe-area-inset-top)-1rem)] data-[swipe-direction=down]:rounded-t-2xl data-[swipe-direction=down]:border-t data-[swipe-direction=down]:translate-y-(--drawer-swipe-movement-y) data-[swipe-direction=down]:data-starting-style:translate-y-full data-[swipe-direction=down]:data-ending-style:translate-y-full',
                  'data-[swipe-direction=left]:inset-y-0 data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:border-r data-[swipe-direction=left]:transform-[translateX(var(--drawer-swipe-movement-x,0px))] data-[swipe-direction=left]:data-starting-style:transform-[translateX(-100%)] data-[swipe-direction=left]:data-ending-style:transform-[translateX(-100%)]',
                  className
               )}
               {...props}
            >
               <div className="bg-muted-foreground/30 mx-auto mt-2.5 hidden h-1.5 w-10 shrink-0 rounded-full group-data-[swipe-direction=down]/drawer:block" />
               {children}
            </DrawerPrimitive.Popup>
         </DrawerPrimitive.Viewport>
      </DrawerPrimitive.Portal>
   );
}

export { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerSwipeArea, DrawerTitle };
