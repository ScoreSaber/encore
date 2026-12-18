'use client';

import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';

import { cn, type ClassNameProps } from '@/components/utils';

function TooltipProvider({ delay = 300, ...props }: TooltipPrimitive.Provider.Props) {
   return <TooltipPrimitive.Provider data-slot="tooltip-provider" delay={delay} {...props} />;
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
   return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
   return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
   className,
   align = 'center',
   alignOffset = 0,
   side = 'top',
   sideOffset = 5,
   children,
   ...props
}: ClassNameProps<TooltipPrimitive.Popup.Props> & Pick<TooltipPrimitive.Positioner.Props, 'align' | 'alignOffset' | 'side' | 'sideOffset'>) {
   return (
      <TooltipPrimitive.Portal>
         <TooltipPrimitive.Positioner className="z-50" align={align} alignOffset={alignOffset} side={side} sideOffset={sideOffset}>
            <TooltipPrimitive.Popup
               data-slot="tooltip-content"
               className={cn(
                  'bg-primary text-primary-foreground animate-in fade-in-0 zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 pointer-events-none z-50 w-fit origin-(--transform-origin) rounded-md px-3 py-1.5 text-xs text-balance',
                  className
               )}
               {...props}
            >
               {children}
               <TooltipPrimitive.Arrow className="bg-primary z-50 size-2.5 rotate-45 rounded-xs data-[side=bottom]:-top-2.5 data-[side=bottom]:translate-y-[calc(50%_+_2px)] data-[side=left]:-right-2.5 data-[side=left]:-translate-x-[calc(50%_+_2px)] data-[side=right]:-left-2.5 data-[side=right]:translate-x-[calc(50%_+_2px)] data-[side=top]:-bottom-2.5 data-[side=top]:-translate-y-[calc(50%_+_2px)]" />
            </TooltipPrimitive.Popup>
         </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
   );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
