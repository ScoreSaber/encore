import type { ComponentProps } from 'react';

import metaLogoUrl from './meta.svg';
import steamLogoUrl from './steam.svg';

import type { StoreKind } from '@/modules/stores/contract';

export function StoreIcon({ store, ...props }: ComponentProps<'img'> & { store: StoreKind }) {
   return <img {...props} src={store === 'steam' ? steamLogoUrl : metaLogoUrl} alt="" draggable={false} />;
}
