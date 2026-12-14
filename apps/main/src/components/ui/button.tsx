import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn, type ClassNameProps } from '@/components/utils';

const primary = 'bg-primary text-primary-foreground hover:bg-primary/90';
const outline =
   'border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50';
const launch = `${primary} cursor-pointer gap-2.5 font-semibold`;

const buttonVariants = cva(
   "inline-flex cursor-default touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,color,border-color,opacity,box-shadow,scale] duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive active:scale-[0.96] data-[slot=dropdown-menu-trigger]:active:!scale-100 data-[slot=popover-trigger]:active:!scale-100",
   {
      variants: {
         variant: {
            default: primary,
            destructive: 'bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60',
            'destructive-outline': 'border border-destructive/40 bg-background text-destructive shadow-xs hover:bg-destructive/10 dark:bg-input/30',
            outline,
            picker: `${outline} font-normal`,
            secondary: 'bg-secondary/60 text-secondary-foreground hover:bg-secondary/40',
            ghost: 'hover:bg-accent hover:text-primary dark:hover:bg-accent/50',
            menu: 'text-muted-foreground hover:bg-accent hover:text-primary dark:hover:bg-accent/50',
            'menu-filled': 'border bg-background/35 text-foreground/80 hover:border-primary/35 hover:bg-background/35 hover:text-primary',
            'ghost-icon': 'text-muted-foreground/50 hover:text-primary active:!scale-100',
            filter: 'bg-secondary/35 text-muted-foreground hover:bg-accent/50 hover:text-foreground border',
            link: 'text-primary cursor-pointer underline-offset-4 hover:underline active:!scale-100',
            'link-muted': 'text-muted-foreground cursor-pointer underline-offset-4 hover:underline active:!scale-100',
            launch,
            'launch-glow': `${launch} shadow-lg shadow-primary/20 hover:shadow-primary/30`
         },
         size: {
            default: 'h-11 px-4 py-2 has-[>svg]:px-3.5 sm:h-9 sm:has-[>svg]:px-3',
            xs: "h-8 gap-1.5 rounded-md px-2.5 text-xs has-[>svg]:px-2 sm:h-6 sm:gap-1 sm:px-2 sm:has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3",
            sm: 'h-10 rounded-md gap-1.5 px-3.5 has-[>svg]:px-3 sm:h-8 sm:px-3 sm:has-[>svg]:px-2.5',
            lg: 'h-12 gap-2.5 rounded-md px-6 font-semibold has-[>svg]:px-4 sm:h-10',
            icon: 'size-11 sm:size-9',
            filter: 'h-auto min-h-9 rounded-md px-3 py-2 text-xs gap-2 sm:min-h-0 sm:px-2.5 sm:py-1.5',
            inline: 'h-auto p-0 text-xs font-normal',
            'icon-xs': "size-8 rounded-md sm:size-6 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3",
            'icon-sm': 'size-10 sm:size-8',
            'icon-lg': 'size-12 sm:size-10'
         },
         split: {
            start: 'rounded-r-none',
            end: 'rounded-l-none border-l border-primary-foreground/20'
         },
         round: {
            true: 'rounded-full'
         },
         reveal: {
            true: 'opacity-0 group-hover/reveal:opacity-100 group-focus-within/reveal:opacity-100'
         }
      },
      defaultVariants: {
         variant: 'default',
         size: 'default'
      }
   }
);

function Button({
   className,
   variant = 'default',
   size = 'default',
   split,
   round,
   reveal,
   ...props
}: ClassNameProps<ButtonPrimitive.Props> & VariantProps<typeof buttonVariants>) {
   return (
      <ButtonPrimitive
         data-slot="button"
         data-variant={variant}
         data-size={size}
         className={cn(buttonVariants({ variant, size, split, round, reveal, className }))}
         {...props}
      />
   );
}

export { Button, buttonVariants };
