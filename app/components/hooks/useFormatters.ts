import { createFormatters, type Formatters } from '@metamask/client-utils';
import { useSyncExternalStore } from 'react';
import I18n from '../../../locales/i18n';
import { selectCurrentCurrency } from '../../selectors/currencyRateController';
import { store } from '../../store';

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

const getUserCurrency = (): string | undefined => {
  try {
    return selectCurrentCurrency(store.getState());
  } catch {
    // No store yet: a formatter called while the app is still loading.
    return undefined;
  }
};

const formattersByLocaleAndCurrency = new Map<string, Formatters>();

/**
 * Returns formatters memoized per locale and user currency. Safe to call
 * outside React; prefer {@link useFormatters} in components.
 *
 * The user's own currency shows its short symbol ("$" for a CAD user's CAD).
 * An amount in any other currency names it ("US$100.00" for that same user),
 * unless the call sets its own `currencyDisplay`.
 *
 * @param locale - Defaults to the app language ("es"). Pass `getAppLocale()` to keep the region's number layout ("es-MX").
 */
export function getFormatters(
  locale: string = getLocaleLanguageCode(),
  userCurrency: string | undefined = getUserCurrency(),
): Formatters {
  const key = `${locale}|${userCurrency ?? ''}`;
  let formatters = formattersByLocaleAndCurrency.get(key);
  if (!formatters) {
    formatters = createFormatters({
      locale,
      currencyDisplay: 'narrowSymbol',
      userCurrency,
    });
    formattersByLocaleAndCurrency.set(key, formatters);
  }
  return formatters;
}

const subscribeToStore = (onChange: () => void) => {
  try {
    return store.subscribe(onChange);
  } catch {
    // No store yet: keep the currency read at first render.
    return () => undefined;
  }
};

export function useFormatters(): Formatters {
  const userCurrency = useSyncExternalStore(subscribeToStore, getUserCurrency);
  return getFormatters(getLocaleLanguageCode(), userCurrency);
}
