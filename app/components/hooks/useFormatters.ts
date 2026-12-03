import { createFormatters, type Formatters } from '@metamask/client-utils';
import I18n from '../../../locales/i18n';

export const getLocaleLanguageCode = () => I18n.locale.split('-')[0];

const formattersByLocale = new Map<string, Formatters>();

/**
 * Returns formatters memoized per locale. Safe to call outside React; prefer
 * {@link useFormatters} in components.
 *
 * @param locale - Defaults to the app language ("es"). Pass `I18n.locale` to keep the region's number layout ("es-MX").
 */
export function getFormatters(
  locale: string = getLocaleLanguageCode(),
): Formatters {
  let formatters = formattersByLocale.get(locale);
  if (!formatters) {
    formatters = createFormatters({ locale });
    formattersByLocale.set(locale, formatters);
  }
  return formatters;
}

export function useFormatters(): Formatters {
  return getFormatters();
}
