import { AppState } from 'react-native';
import { getLocales } from 'expo-localization';
import I18n from '../../locales/i18n';

let cachedDeviceRegion: string | null | undefined;
const regionListeners = new Set<() => void>();
let appStateListenerRegistered = false;

function ensureAppStateListenerRegistered() {
  if (appStateListenerRegistered) {
    return;
  }
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      cachedDeviceRegion = undefined;
      regionListeners.forEach((listener) => listener());
    }
  });
  appStateListenerRegistered = true;
}

function getDeviceRegion(): string | null {
  ensureAppStateListenerRegistered();
  if (cachedDeviceRegion === undefined) {
    // Primary locale only, so a secondary language can't lend its region
    cachedDeviceRegion = getLocales()[0]?.regionCode ?? null;
  }
  return cachedDeviceRegion;
}

// Language changes need no event: Main remounts the navigator when I18n.locale changes
export function subscribeToDeviceRegionChanges(listener: () => void) {
  ensureAppStateListenerRegistered();
  regionListeners.add(listener);
  return () => {
    regionListeners.delete(listener);
  };
}

// Same lookup as getAppLocale, which skips I18n.locale when there are no translations
function getResolvedAppLanguage() {
  if (!I18n.translations) {
    return 'en';
  }
  const bare = I18n.locale.split('-')[0];
  return bare in I18n.translations ? bare : 'en';
}

const traditionalZhRegions = new Set(['TW', 'HK', 'MO']);

function getDefaultScriptForZh(region: string) {
  return traditionalZhRegions.has(region.toUpperCase()) ? 'Hant' : 'Hans';
}

function resolveFormattingLocale(
  appLanguage: string,
  deviceRegion: string | null,
) {
  if (!deviceRegion) {
    return appLanguage;
  }

  const parts = [appLanguage];

  // Keep app's Simplified (Hans) script for Chinese when region default differs
  if (appLanguage === 'zh') {
    const appScript = 'Hans';
    const regionDefaultScript = getDefaultScriptForZh(deviceRegion);
    if (appScript !== regionDefaultScript) {
      parts.push(appScript);
    }
  }

  parts.push(deviceRegion);

  try {
    return Intl.getCanonicalLocales(parts.join('-'))[0];
  } catch {
    return appLanguage;
  }
}

export function getFormattingLocale() {
  return resolveFormattingLocale(getResolvedAppLanguage(), getDeviceRegion());
}
