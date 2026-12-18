'use client';

import * as React from 'react';

import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn, type ClassNameProps } from '@/components/utils';

const scrollAreaVariants = cva('relative', {
   variants: {
      variant: {
         default: '',
         framed: 'bg-muted/20 rounded-lg border'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

function ScrollArea({
   className,
   children,
   variant,
   contentClassName,
   viewportRef,
   ...props
}: ClassNameProps<ScrollAreaPrimitive.Root.Props> &
   VariantProps<typeof scrollAreaVariants> & {
      contentClassName?: string;
      viewportRef?: React.Ref<HTMLDivElement>;
   }) {
   return (
      <ScrollAreaPrimitive.Root data-slot="scroll-area" className={cn(scrollAreaVariants({ variant }), className)} {...props}>
         <ScrollAreaPrimitive.Viewport ref={viewportRef} data-slot="scroll-area-viewport" className="size-full rounded-[inherit] outline-none">
            <ScrollAreaPrimitive.Content className={contentClassName}>{children}</ScrollAreaPrimitive.Content>
         </ScrollAreaPrimitive.Viewport>
         <ScrollBar />
         <ScrollAreaPrimitive.Corner />
      </ScrollAreaPrimitive.Root>
   );
}

function ScrollBar({ className, orientation = 'vertical', ...props }: ClassNameProps<ScrollAreaPrimitive.Scrollbar.Props>) {
   return (
      <ScrollAreaPrimitive.Scrollbar
         data-slot="scroll-area-scrollbar"
         orientation={orientation}
         className={cn(
            'flex touch-none p-px opacity-0 transition-opacity delay-600 duration-0 select-none data-hovering:opacity-100 data-hovering:delay-0 data-scrolling:opacity-100 data-scrolling:delay-0',
            orientation === 'vertical' && 'h-full w-2.5 border-l border-l-transparent',
            orientation === 'horizontal' && 'h-2.5 flex-col border-t border-t-transparent',
            className
         )}
         {...props}
      >
         <ScrollAreaPrimitive.Thumb data-slot="scroll-area-thumb" className="bg-border relative flex-1 rounded-full" />
      </ScrollAreaPrimitive.Scrollbar>
   );
}

export { ScrollArea, ScrollBar };
