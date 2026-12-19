import { useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import I18n, { I18nEvents } from '../../../../../locales/i18n';
import {
  normalizeLanguageCode,
  selectPreferencesLocale,
} from '../../../../selectors/preferencesController';

const DEFAULT_LANGUAGE = 'en';

const subscribeToLocale = (onLocaleChanged: () => void): (() => void) => {
  I18nEvents?.addListener?.('localeChanged', onLocaleChanged);
  return () => {
    I18nEvents?.removeListener?.('localeChanged', onLocaleChanged);
  };
};

const getI18nLocaleSnapshot = (): string => I18n?.locale ?? DEFAULT_LANGUAGE;

/**
 * Returns the user's normalized ISO 639-1 language code.
 *
 * Prefers `PreferencesController.currentLocale` when set, otherwise the live
 * `I18n.locale` snapshot. Subscribes to `I18nEvents` (`localeChanged`) so
 * changing the app language in Settings updates the feed without a restart.
 */
export const useUserLanguage = (): string => {
  // Subscribing triggers a re-render when `setLocale()` updates `I18n.locale`.
  const i18nLocale = useSyncExternalStore(
    subscribeToLocale,
    getI18nLocaleSnapshot,
    getI18nLocaleSnapshot,
  );
  const preferencesLocale = useSelector(selectPreferencesLocale);

  return (
    normalizeLanguageCode(preferencesLocale) ??
    normalizeLanguageCode(i18nLocale) ??
    DEFAULT_LANGUAGE
  );
};
