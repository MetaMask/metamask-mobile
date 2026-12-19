import { AppState } from 'react-native';
import { getLocales } from 'expo-localization';
import I18n from '../../locales/i18n';
import ReduxService from '../core/redux';
import type { ReduxStore } from '../core/redux/types';
import type { RootState } from '../reducers';
import { selectRemoteFeatureFlags } from '../selectors/featureFlagController';
import { validatedVersionGatedFeatureFlag } from './remoteFeatureFlag';

let cachedDeviceRegion: string | null | undefined;
const listeners = new Set<() => void>();
let appStateListenerRegistered = false;
let storeListenerRegistered = false;

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function ensureAppStateListenerRegistered() {
  if (appStateListenerRegistered) {
    return;
  }
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      cachedDeviceRegion = undefined;
      notifyListeners();
    }
  });
  appStateListenerRegistered = true;
}

function selectMobileRegionFormattingEnabled(state: RootState) {
  return (
    validatedVersionGatedFeatureFlag(
      selectRemoteFeatureFlags(state).mobileRegionFormatting,
    ) ?? false
  );
}

// Remote flags can arrive after launch, so tell listeners when the flag flips
function ensureStoreListenerRegistered(store: ReduxStore) {
  if (storeListenerRegistered) {
    return;
  }
  let enabled = selectMobileRegionFormattingEnabled(store.getState());
  store.subscribe(() => {
    const nextEnabled = selectMobileRegionFormattingEnabled(store.getState());
    if (nextEnabled !== enabled) {
      enabled = nextEnabled;
      notifyListeners();
    }
  });
  storeListenerRegistered = true;
}

// Same as getHapticGateOptions: the store doesn't exist yet early in startup
function getStore() {
  try {
    return ReduxService.store;
  } catch {
    return undefined;
  }
}

function isRegionFormattingEnabled() {
  const store = getStore();
  return store ? selectMobileRegionFormattingEnabled(store.getState()) : false;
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
export function subscribeToFormattingLocaleChanges(listener: () => void) {
  ensureAppStateListenerRegistered();
  const store = getStore();
  if (store) {
    ensureStoreListenerRegistered(store);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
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
  const appLanguage = getResolvedAppLanguage();
  // Flag off: language only, as before region formatting
  if (!isRegionFormattingEnabled()) {
    return appLanguage;
  }
  return resolveFormattingLocale(appLanguage, getDeviceRegion());
}
