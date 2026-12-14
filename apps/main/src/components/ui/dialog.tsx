'use client';

import * as React from 'react';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useMediaQuery } from '@base-ui/react/unstable-use-media-query';
import { cva, type VariantProps } from 'class-variance-authority';
import { XIcon } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import { Drawer, DrawerClose, DrawerContent } from '@/components/ui/drawer';
import { cn, type ClassNameProps } from '@/components/utils';

const DialogContext = React.createContext<{ open: boolean | undefined; isMobile: boolean }>({ open: undefined, isMobile: false });

function Dialog(
   props: Pick<React.ComponentProps<typeof Drawer>, 'open' | 'defaultOpen' | 'onOpenChange' | 'modal' | 'disablePointerDismissal' | 'children'>
) {
   const isMobile = useMediaQuery('(width < 40rem)', { noSsr: true });
   const Root = isMobile ? Drawer : DialogPrimitive.Root;
   return (
      <DialogContext.Provider value={{ open: props.open, isMobile }}>
         <Root {...props} />
      </DialogContext.Provider>
   );
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
   return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
   return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
   return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: ClassNameProps<DialogPrimitive.Backdrop.Props>) {
   return (
      <DialogPrimitive.Backdrop
         data-slot="dialog-overlay"
         className={cn(
            'data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 fixed inset-0 z-50 bg-black/50',
            className
         )}
         {...props}
      />
   );
}

function DialogContent({
   className,
   children,
   showCloseButton = true,
   ...props
}: ClassNameProps<Omit<DialogPrimitive.Popup.Props, 'render' | 'style'>> & {
   showCloseButton?: boolean;
}) {
   const common = useTranslations('common');
   const { open, isMobile } = React.useContext(DialogContext);
   const openChildren = React.useRef(children);

   if (open !== false) openChildren.current = children;

   const rendered = open === false ? openChildren.current : children;

   if (isMobile) {
      return (
         <DrawerContent className="w-full max-w-none overflow-hidden shadow-2xl" {...props}>
            {showCloseButton && <DrawerClose />}
            <div className={cn('grid min-h-0 flex-auto gap-4 overflow-y-auto px-5 pt-3 pb-safe-5', className)}>{rendered}</div>
         </DrawerContent>
      );
   }

   return (
      <DialogPortal>
         <DialogOverlay />
         <DialogPrimitive.Popup
            data-slot="dialog-content"
            className={cn(
               'bg-background data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border p-6 shadow-lg duration-200 outline-none sm:max-w-lg',
               className
            )}
            {...props}
         >
            {rendered}
            {showCloseButton && (
               <DialogPrimitive.Close
                  data-slot="dialog-close"
                  className="absolute top-2.5 right-2.5 flex size-8 items-center justify-center rounded-md opacity-70 transition-opacity outline-none hover:opacity-100 disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
               >
                  <XIcon />
                  <span className="sr-only">{common('close')}</span>
               </DialogPrimitive.Close>
            )}
         </DialogPrimitive.Popup>
      </DialogPortal>
   );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
   return <div data-slot="dialog-header" className={cn('flex flex-col gap-2 pr-7 text-left sm:pr-0', className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
   return (
      <div data-slot="dialog-footer" className={cn('flex flex-col-reverse gap-2 empty:hidden sm:flex-row sm:justify-end', className)} {...props} />
   );
}

function DialogCloseButton(props: Omit<React.ComponentProps<typeof Button>, 'children'>) {
   const common = useTranslations('common');
   const { isMobile } = React.useContext(DialogContext);
   if (isMobile) return null;

   return (
      <Button type="button" size="sm" {...props}>
         {common('close')}
      </Button>
   );
}

function DialogTitle({ className, ...props }: ClassNameProps<DialogPrimitive.Title.Props>) {
   return (
      <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-lg leading-tight font-semibold sm:leading-none', className)} {...props} />
   );
}

const dialogDescriptionVariants = cva('', {
   variants: {
      variant: {
         hidden: 'sr-only',
         visible: 'text-foreground text-sm leading-normal',
         muted: 'text-muted-foreground text-sm leading-relaxed'
      }
   },
   defaultVariants: {
      variant: 'hidden'
   }
});

function DialogDescription({
   className,
   variant,
   ...props
}: ClassNameProps<DialogPrimitive.Description.Props> & VariantProps<typeof dialogDescriptionVariants>) {
   return <DialogPrimitive.Description data-slot="dialog-description" className={cn(dialogDescriptionVariants({ variant }), className)} {...props} />;
}

export {
   Dialog,
   DialogClose,
   DialogCloseButton,
   DialogContent,
   DialogDescription,
   DialogFooter,
   DialogHeader,
   DialogOverlay,
   DialogPortal,
   DialogTitle,
   DialogTrigger
};
