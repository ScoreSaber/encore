'use client';

import * as React from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/components/utils';

function Table({ className, ...props }: React.ComponentProps<'table'>) {
   return (
      <div data-slot="table-container" className="relative w-full overflow-x-auto">
         <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
      </div>
   );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
   return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />;
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
   return <tbody data-slot="table-body" className={cn('[&_tr:hover]:bg-muted/50 [&_tr:last-child]:border-0', className)} {...props} />;
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
   return <tfoot data-slot="table-footer" className={cn('bg-muted/50 border-t font-medium [&>tr]:last:border-b-0', className)} {...props} />;
}

const tableRowVariants = cva('data-[state=selected]:bg-muted border-b transition-colors', {
   variants: {
      variant: {
         default: '',
         muted: 'text-muted-foreground',
         dimmed: 'opacity-60'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

function TableRow({ className, variant, ...props }: React.ComponentProps<'tr'> & VariantProps<typeof tableRowVariants>) {
   return <tr data-slot="table-row" className={cn(tableRowVariants({ variant }), className)} {...props} />;
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
   return (
      <th
         data-slot="table-head"
         className={cn(
            'text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-0.5',
            className
         )}
         {...props}
      />
   );
}

const tableCellVariants = cva('p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-0.5', {
   variants: {
      variant: {
         default: '',
         muted: 'text-muted-foreground'
      },
      size: {
         default: '',
         xs: 'text-xs',
         compact: 'py-1.5'
      }
   },
   defaultVariants: {
      variant: 'default',
      size: 'default'
   }
});

function TableCell({ className, variant, size, ...props }: React.ComponentProps<'td'> & VariantProps<typeof tableCellVariants>) {
   return <td data-slot="table-cell" className={cn(tableCellVariants({ variant, size }), className)} {...props} />;
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
   return <caption data-slot="table-caption" className={cn('text-muted-foreground mt-4 text-sm', className)} {...props} />;
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
