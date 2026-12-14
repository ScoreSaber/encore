import { cn } from '@/components/utils';

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
   return (
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
         <div className={cn('px-gutter pb-safe-6 mx-auto flex w-full max-w-7xl min-w-0 flex-col pt-4 sm:px-8 sm:py-8', className)}>{children}</div>
      </div>
   );
}
