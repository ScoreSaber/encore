import { useState, type ComponentProps } from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/components/utils';

const remoteImageVariants = cva('', {
   variants: {
      variant: {
         default: '',
         thumbnail: 'rounded-sm',
         framed: 'bg-muted rounded-md border'
      }
   },
   defaultVariants: {
      variant: 'default'
   }
});

export function RemoteImage({ className, variant, onError, src, ...props }: ComponentProps<'img'> & VariantProps<typeof remoteImageVariants>) {
   const [failedSrc, setFailedSrc] = useState<string | Blob | undefined>(undefined);
   const hidden = src !== undefined && failedSrc === src;

   return (
      <img
         loading="lazy"
         decoding="async"
         referrerPolicy="no-referrer"
         {...props}
         className={cn(remoteImageVariants({ variant }), className)}
         src={src}
         hidden={hidden || props.hidden}
         onError={(event) => {
            onError?.(event);
            setFailedSrc(src);
         }}
      />
   );
}
