'use client';

import { Collapsible as CollapsiblePrimitive } from '@base-ui/react/collapsible';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn, type ClassNameProps } from '@/components/utils';

const collapsibleVariants = cva('', {
   variants: {
      dimmed: {
         true: 'transition-opacity opacity-50',
         false: 'transition-opacity'
      }
   }
});

function Collapsible({ className, dimmed, ...props }: ClassNameProps<CollapsiblePrimitive.Root.Props> & VariantProps<typeof collapsibleVariants>) {
   return <CollapsiblePrimitive.Root data-slot="collapsible" className={cn(collapsibleVariants({ dimmed }), className)} {...props} />;
}

const collapsibleTriggerVariants = cva('', {
   variants: {
      variant: {
         default: '',
         section: 'flex items-center gap-2 rounded-md py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

function CollapsibleTrigger({
   className,
   variant,
   ...props
}: ClassNameProps<CollapsiblePrimitive.Trigger.Props> & VariantProps<typeof collapsibleTriggerVariants>) {
   return (
      <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" className={cn(collapsibleTriggerVariants({ variant }), className)} {...props} />
   );
}

const collapsibleContentVariants = cva('', {
   variants: {
      variant: {
         default: '',
         divided: 'border-t border-border/50 [&>*+*]:border-t [&>*+*]:border-border/50'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

function CollapsibleContent({
   className,
   variant,
   ...props
}: ClassNameProps<CollapsiblePrimitive.Panel.Props> & VariantProps<typeof collapsibleContentVariants>) {
   return (
      <CollapsiblePrimitive.Panel data-slot="collapsible-content" className={cn(collapsibleContentVariants({ variant }), className)} {...props} />
   );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
