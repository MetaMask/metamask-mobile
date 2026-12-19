import { createFormatters, type Formatters } from '@metamask/client-utils';
import I18n from '../../../locales/i18n';
import { getFormattingLocale } from '../../util/locale';
import { useFormattingLocale } from './useFormattingLocale';

const FALLBACK_LOCALE = 'en';

/**
 * The locale for numbers and dates: the app language, or English when the app
 * has no translation for it. Text falls back the same way, so a device set to
 * an unsupported language (Persian, say) never shows Persian digits on English
 * screens.
 */
export const getAppLocale = (locale: string = I18n.locale): string =>
  I18n.translations?.[locale.split('-')[0]] ? locale : FALLBACK_LOCALE;

export const getLocaleLanguageCode = (locale?: string) =>
  getAppLocale(locale).split('-')[0];

const formattersByLocale = new Map<string, Formatters>();

/**
 * Returns formatters memoized per locale. Safe to call outside React; prefer
 * {@link useFormatters} in components.
 *
 * @param locale - Defaults to the app language, plus the device region when mobileRegionFormatting is on ("en-DE").
 */
export function getFormatters(
  locale: string = getFormattingLocale(),
): Formatters {
  let formatters = formattersByLocale.get(locale);
  if (!formatters) {
    formatters = createFormatters({ locale });
    formattersByLocale.set(locale, formatters);
  }
  return formatters;
}

export function useFormatters(): Formatters {
  return getFormatters(useFormattingLocale());
}
