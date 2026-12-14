'use client';

import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn, type ClassNameProps } from '@/components/utils';

const outline = 'border border-input bg-transparent shadow-xs hover:bg-accent hover:text-accent-foreground';

const toggleVariants = cva(
   "inline-flex cursor-default items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow,scale] duration-150 outline-none hover:bg-muted hover:text-muted-foreground active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-pressed:bg-accent data-pressed:text-accent-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
   {
      variants: {
         variant: {
            default: 'bg-transparent',
            outline,
            accent: `${outline} data-pressed:border-primary data-pressed:bg-primary/15 data-pressed:text-primary`
         },
         size: {
            default: 'h-9 min-w-9 px-2',
            xs: 'h-8 min-w-8 gap-1.5 px-2.5 text-xs sm:h-7 sm:px-2',
            sm: 'h-8 min-w-8 px-1.5',
            lg: 'h-10 min-w-10 px-2.5'
         }
      },
      defaultVariants: {
         variant: 'default',
         size: 'default'
      }
   }
);

function Toggle({ className, variant, size, ...props }: ClassNameProps<TogglePrimitive.Props> & VariantProps<typeof toggleVariants>) {
   return <TogglePrimitive data-slot="toggle" className={cn(toggleVariants({ variant, size, className }))} {...props} />;
}

export { Toggle, toggleVariants };
