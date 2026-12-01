import ReactNative from 'react-native';
import StorageWrapper from '../app/store/storage-wrapper';
import I18n from 'react-native-i18n';
// eslint-disable-next-line import-x/no-nodejs-modules
import { EventEmitter } from 'events';

import { LANGUAGE } from '../app/constants/storage';
import { loadIntlNumberFormatLocale } from '../app/core/IntlNumberFormatSetup';

// Import all locales
import de from './languages/de';
import el from './languages/el';
import en from './languages/en';
import es from './languages/es';
import fr from './languages/fr';
import hi from './languages/hi';
import id from './languages/id';
import ja from './languages/ja';
import ko from './languages/ko';
import pt from './languages/pt';
import ru from './languages/ru';
import tl from './languages/tl';
import tr from './languages/tr';
import vi from './languages/vi';
import zh from './languages/zh';

export const supportedTranslations = {
  de,
  el,
  en,
  es,
  fr,
  hi,
  id,
  ja,
  ko,
  pt,
  ru,
  tl,
  tr,
  vi,
  zh,
};

export const I18nEvents = new EventEmitter();

// Should the app fallback to English if user locale doesn't exists
I18n.fallbacks = true;
I18n.defaultLocale = 'en';
// Restrict placeholders to just "{{ }}" syntax, to avoid errors with "%{{ }}" in Turkish
// Default is `/(?:\{\{|%\{)(.*?)(?:\}\}?)/gm`, which supports "{{ }}" and "%{ }" syntax
I18n.placeholder = /\{\{(.*?)\}\}/gm
// Define the supported translations
I18n.translations = supportedTranslations;
loadIntlNumberFormatLocale(I18n.locale);
// If language selected get locale
getUserPreferableLocale();

// Uncomment this for using RTL
//const currentLocale = I18n.currentLocale();

// Is it a RTL language?
export const isRTL = false; // currentLocale.indexOf('jaJp') === 0;

// Set locale
export async function setLocale(locale) {
  const localeChanged = I18n.locale !== locale;
  loadIntlNumberFormatLocale(locale);
  I18n.locale = locale;
  await StorageWrapper.setItem(LANGUAGE, locale);
  if (localeChanged) {
    I18nEvents.emit('localeChanged', locale);
  }
}

/**
 * Human-readable language names for the settings language selector only.
 * Labels use each language's native form (endonyms); keys are unchanged locale codes.
 *
 * @returns {Record<string, string>} locale code → display label
 */
export function getLanguages() {
  return {
    de: 'Deutsch',
    el: 'Ελληνικά',
    en: 'English',
    es: 'Español',
    fr: 'Français',
    hi: 'हिन्दी',
    id: 'Bahasa Indonesia',
    ja: '日本語',
    ko: '한국어',
    pt: 'Português (Brasil)',
    ru: 'Русский',
    tl: 'Filipino',
    tr: 'Türkçe',
    vi: 'Tiếng Việt',
    zh: '简体中文',
  };
}

// Allow RTL alignment in RTL languages
ReactNative.I18nManager.allowRTL(isRTL);

// The method we'll use instead of a regular string
export function strings(name, params = {}) {
  return I18n.t(name, params);
}

// Allow persist locale after app closed
async function getUserPreferableLocale() {
  const locale = await StorageWrapper.getItem(LANGUAGE);
  if (locale && I18n.locale !== locale) {
    loadIntlNumberFormatLocale(locale);
    I18n.locale = locale;
    I18nEvents.emit('localeChanged', locale);
  }
}

export default I18n;
