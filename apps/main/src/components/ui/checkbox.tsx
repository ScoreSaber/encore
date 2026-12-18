'use client';

import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';
import { cva, type VariantProps } from 'class-variance-authority';
import { CheckIcon, MinusIcon } from 'lucide-react';

import { cn, type ClassNameProps } from '@/components/utils';

const checkboxVariants = cva(
   'peer border-input dark:bg-input/30 data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary data-checked:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:border-primary dark:data-indeterminate:bg-primary aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive inline-flex size-4 shrink-0 cursor-default items-center justify-center rounded-sm border align-middle shadow-xs transition-shadow outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50',
   {
      variants: {
         variant: {
            default: '',
            accent: 'border-accent-foreground/40'
         }
      },
      defaultVariants: {
         variant: 'default'
      }
   }
);

function Checkbox({
   className,
   variant,
   indeterminate,
   ...props
}: ClassNameProps<CheckboxPrimitive.Root.Props> & VariantProps<typeof checkboxVariants>) {
   return (
      <CheckboxPrimitive.Root data-slot="checkbox" indeterminate={indeterminate} className={cn(checkboxVariants({ variant }), className)} {...props}>
         <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="grid place-content-center text-current transition-none">
            {indeterminate ? <MinusIcon className="size-3.5" /> : <CheckIcon className="size-3.5" />}
         </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
   );
}

export { Checkbox };
