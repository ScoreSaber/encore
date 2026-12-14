import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
   appId: 'com.scoresaber.encore',
   appName: 'Encore',
   webDir: 'dist',
   loggingBehavior: 'none',
   android: {
      allowMixedContent: false,
      backgroundColor: '#09090b'
   },
   ios: {
      backgroundColor: '#09090b',
      contentInset: 'never'
   },
   plugins: {
      Nodejs: {
         nodeDir: 'nodejs',
         startMode: 'manual'
      }
   }
};

export default config;
