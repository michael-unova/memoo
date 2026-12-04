import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Memoo Android app. It opens the live web app (always up to date, no new APK needed for normal
 * updates) and adds what only a real app can do: native Google sign-in, push notifications,
 * the back button and the system bars. native-shell holds the page shown when there is no internet.
 */
const config: CapacitorConfig = {
  appId: 'mg.memoo.app',
  appName: 'Memoo',
  webDir: 'native-shell',
  server: {
    url: 'https://memoo-e9y.pages.dev',
    errorPath: 'offline.html',
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#1B1F2A',
  },
  plugins: {
    SystemBars: { insetsHandling: 'css', style: 'LIGHT' },
    SplashScreen: { launchShowDuration: 900, backgroundColor: '#1B1F2A', showSpinner: false, androidScaleType: 'CENTER_INSIDE' },
    Keyboard: { resize: 'native' },
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] },
    FirebaseMessaging: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
};

export default config;
