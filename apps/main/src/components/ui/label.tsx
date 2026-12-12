'use client';

import * as React from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/components/utils';

const labelVariants = cva(
   'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50',
   {
      variants: {
         size: {
            default: 'text-sm leading-none',
            sm: 'text-xs leading-none'
         }
      },
      defaultVariants: {
         size: 'default'
      }
   }
);

function Label({ className, size, ...props }: React.ComponentProps<'label'> & VariantProps<typeof labelVariants>) {
   return <label data-slot="label" className={cn(labelVariants({ size }), className)} {...props} />;
}

export { Label };
