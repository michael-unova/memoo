import { Capacitor } from '@capacitor/core';

/** True inside the Memoo Android app, false in a browser or the installed web app. */
export const isNativeApp = Capacitor.isNativePlatform();

/** Plugins added in a later APK may be missing in an older one: check before calling them. */
export function hasPlugin(name: string): boolean {
  return isNativeApp && Capacitor.isPluginAvailable(name);
}
