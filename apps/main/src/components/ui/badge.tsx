import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/components/utils';

const badgeVariants = cva(
   'inline-flex items-center justify-center rounded-full border border-transparent px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden',
   {
      variants: {
         variant: {
            default: 'bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
            secondary: 'bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90',
            destructive: 'bg-destructive text-white [a&]:hover:bg-destructive/90 dark:bg-destructive/60',
            outline: 'border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
            muted: 'border-border text-muted-foreground font-normal [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
            ghost: '[a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
            link: 'text-primary underline-offset-4 [a&]:hover:underline'
         },
         size: {
            default: '',
            sm: 'px-1.5 py-0 text-[10px] leading-4'
         }
      },
      defaultVariants: {
         variant: 'default',
         size: 'default'
      }
   }
);

type BadgeProps = useRender.ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

function Badge({ className, variant = 'default', size = 'default', render, ...props }: BadgeProps) {
   return useRender({
      defaultTagName: 'span',
      props: mergeProps<'span'>({ className: cn(badgeVariants({ variant, size }), className) }, props),
      render,
      state: { slot: 'badge', variant }
   });
}

export { Badge, badgeVariants, type BadgeProps };
