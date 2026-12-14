import { useTranslations } from 'use-intl';

import type { Target } from '@/modules/targets/contract';

export const onPhone = window.encore.questBluetooth !== undefined;
export const onHeadset = window.encore.runtime === 'mobile' && !onPhone;
export const managesHeadsets = window.encore.runtime === 'desktop' || onPhone;

export function useHeadsetStatus() {
   const t = useTranslations('quest.headsetStatus');

   return (headset: Target) => {
      const via = headset.via ?? '';
      if (headset.status === 'unpaired') return t('unpaired');
      if (headset.status !== 'ready') return t('offline', { connection: headset.connection ?? 'other', via });
      return t('connected', { connection: headset.connection ?? 'usb', via });
   };
}
