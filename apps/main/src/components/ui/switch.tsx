'use client';

import { Switch as SwitchPrimitive } from '@base-ui/react/switch';

import { cn, type ClassNameProps } from '@/components/utils';

function Switch({
   className,
   size = 'default',
   ...props
}: ClassNameProps<SwitchPrimitive.Root.Props> & {
   size?: 'sm' | 'default';
}) {
   return (
      <SwitchPrimitive.Root
         data-slot="switch"
         data-size={size}
         className={cn(
            'peer group/switch inline-flex shrink-0 items-center rounded-full border border-transparent shadow-xs transition-colors outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=default]:h-6 data-[size=default]:w-10.5 sm:data-[size=default]:h-[1.15rem] sm:data-[size=default]:w-8 data-[size=sm]:h-3.5 data-[size=sm]:w-6 data-checked:bg-primary data-unchecked:bg-input dark:data-unchecked:bg-input/80',
            className
         )}
         {...props}
      >
         <SwitchPrimitive.Thumb
            data-slot="switch-thumb"
            className="bg-background dark:data-checked:bg-primary-foreground dark:data-unchecked:bg-foreground pointer-events-none block rounded-full ring-0 transition-transform group-data-[size=default]/switch:size-5 group-data-[size=sm]/switch:size-3 data-checked:translate-x-full data-unchecked:translate-x-0 sm:group-data-[size=default]/switch:size-4 sm:data-checked:translate-x-[calc(100%-2px)]"
         />
      </SwitchPrimitive.Root>
   );
}

export { Switch };
