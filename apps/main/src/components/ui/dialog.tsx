'use client';

import * as React from 'react';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { XIcon } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { Button } from '@/components/ui/button';
import { cn, type ClassNameProps } from '@/components/utils';

const DialogOpenContext = React.createContext<boolean | undefined>(undefined);

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
   return (
      <DialogOpenContext.Provider value={props.open}>
         <DialogPrimitive.Root data-slot="dialog" {...props} />
      </DialogOpenContext.Provider>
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
}: ClassNameProps<DialogPrimitive.Popup.Props> & {
   showCloseButton?: boolean;
}) {
   const common = useTranslations('common');
   const open = React.useContext(DialogOpenContext);
   const openChildren = React.useRef(children);

   if (open !== false) openChildren.current = children;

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
            {open === false ? openChildren.current : children}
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
   return <div data-slot="dialog-header" className={cn('flex flex-col gap-2 text-center sm:text-left', className)} {...props} />;
}

function DialogFooter({
   className,
   showCloseButton = false,
   children,
   ...props
}: React.ComponentProps<'div'> & {
   showCloseButton?: boolean;
}) {
   return (
      <div data-slot="dialog-footer" className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props}>
         {children}
         {showCloseButton && <DialogPrimitive.Close render={<Button variant="outline" />}>Close</DialogPrimitive.Close>}
      </div>
   );
}

function DialogTitle({ className, ...props }: ClassNameProps<DialogPrimitive.Title.Props>) {
   return <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-lg leading-none font-semibold', className)} {...props} />;
}

const dialogDescriptionVariants = cva('', {
   variants: {
      variant: {
         hidden: 'sr-only',
         visible: 'text-sm leading-normal',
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

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger };
