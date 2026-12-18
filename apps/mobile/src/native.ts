import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

import type { NativeFileChoice, NativeFileOpenResult, NativeFileSaveResult, NativeQuestBluetooth, ScanPairingQr } from '@/ipc/mobile-bridge';

type EncoreDevicePlugin = NativeQuestBluetooth & {
   isHeadset: () => Promise<{ headset: boolean }>;
   getSecretKey: () => Promise<{ key: string; backend: 'android_keystore' | 'keychain' }>;
   chooseFile: (options: { extensions: string[] }) => Promise<NativeFileChoice>;
   saveTextFile: (options: { fileName: string; text: string }) => Promise<NativeFileSaveResult>;
   openTextFile: (options: { fileName: string; text: string }) => Promise<NativeFileOpenResult>;
   copyText: (options: { text: string }) => Promise<void>;
   openLink: (options: { url: string }) => Promise<{ status: 'opened' | 'blocked' }>;
   setDaemonEnabled: (options: { enabled: boolean }) => Promise<void>;
   findAdbConnectPort: (options: { host: string }) => Promise<{ port: number }>;
   scanPairingQr: ScanPairingQr;
   takePendingUrls: () => Promise<{ urls: string[] }>;
   addListener: (eventName: 'urlOpened', listener: (event: { url: string }) => void) => Promise<PluginListenerHandle>;
};

export const EncoreDevice = registerPlugin<EncoreDevicePlugin>('EncoreDevice');
