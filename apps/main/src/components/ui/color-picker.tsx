import { useState } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';
import { HexColorPicker } from 'react-colorful';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/components/utils';

const colorPickerTriggerVariants = cva('bg-swatch! border shadow-xs', {
   variants: {
      variant: {
         default: '',
         swatch: 'size-7 rounded-full p-0'
      },
      selected: {
         true: 'ring-2 ring-ring ring-offset-2'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

type ColorPickerProps = VariantProps<typeof colorPickerTriggerVariants> & {
   className?: string;
   disabled?: boolean;
   inputLabel: string;
   label: string;
   value: string;
   onChange: (value: string) => void;
};

function parseHexColor(value: string) {
   const hex = value.trim().replace(/^#/, '');
   if (/^[0-9a-f]{3}$/i.test(hex)) {
      return `#${hex.replace(/./g, '$&$&').toLowerCase()}`;
   }
   return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : undefined;
}

export function ColorPicker({ className, variant, selected, disabled, inputLabel, label, value, onChange }: ColorPickerProps) {
   const [open, setOpen] = useState(false);
   const [draft, setDraft] = useState(() => ({ color: value, input: value }));
   const swatch: React.CSSProperties & { '--swatch-color': string } = { '--swatch-color': value };

   function commitColor(color: string) {
      setDraft({ ...draft, color, input: color });
      if (color !== value) onChange(color);
   }

   function commitHexInput() {
      const color = parseHexColor(draft.input);
      if (color === undefined) {
         setDraft({ ...draft, input: draft.color });
         return;
      }
      commitColor(color);
   }

   return (
      <Popover
         open={open}
         onOpenChange={(nextOpen) => {
            if (nextOpen) setDraft({ color: value, input: value });
            else commitHexInput();
            setOpen(nextOpen);
         }}
      >
         <PopoverTrigger
            render={
               <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(colorPickerTriggerVariants({ variant, selected }), className)}
                  disabled={disabled}
                  aria-label={label}
                  style={swatch}
               />
            }
         />
         <PopoverContent className="flex w-60 flex-col gap-3">
            <HexColorPicker
               aria-label={label}
               className="encore-color-picker"
               color={draft.color}
               onChange={(color) => {
                  setDraft({ ...draft, color, input: color });
               }}
               onChangeEnd={commitColor}
            />
            <Input
               aria-label={inputLabel}
               aria-invalid={parseHexColor(draft.input) === undefined}
               autoCapitalize="none"
               autoComplete="off"
               maxLength={7}
               placeholder="#rrggbb"
               spellCheck={false}
               value={draft.input}
               onBlur={commitHexInput}
               onChange={(event) => setDraft({ ...draft, input: event.currentTarget.value })}
               onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                     if (event.nativeEvent.isComposing) return;
                     commitHexInput();
                     event.currentTarget.blur();
                  } else if (event.key === 'Escape') {
                     setDraft({ color: value, input: value });
                     setOpen(false);
                  }
               }}
            />
         </PopoverContent>
      </Popover>
   );
}
