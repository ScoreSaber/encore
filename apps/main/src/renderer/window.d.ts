import type { EncoreApi } from '@/ipc/api';
import type { NativeQuestBluetooth, ScanPairingQr } from '@/ipc/mobile-bridge';

declare global {
   interface Window {
      encore: EncoreApi & {
         scanPairingQr?: ScanPairingQr;
         questBluetooth?: NativeQuestBluetooth;
      };
   }
}

declare module 'react' {
   interface CSSProperties {
      [property: `--${string}`]: string | number | undefined;
   }
}
