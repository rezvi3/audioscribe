import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.audioscribe.studio',
  appName: 'AudioScribe',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
