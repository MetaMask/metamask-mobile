import { useCallback, useContext, useSyncExternalStore } from 'react';
import { ReactReduxContext } from 'react-redux';
import { createFormatters, type Formatters } from '@metamask/client-utils';
import I18n from '../../../locales/i18n';
import ReduxService from '../../core/redux';
import { selectCurrentCurrency } from '../../selectors/currencyRateController';
import { getFormattingLocale } from '../../util/locale';
import { useFormattingLocale } from './useFormattingLocale';

const FALLBACK_LOCALE = 'en';

/**
 * The locale for numbers and dates: the app language, or English when the app
 * has no translation for it. Text falls back the same way, so a device set to
 * an unsupported language (Persian, say) never shows Persian digits on English
 * screens.
 */
export const getAppLocale = (): string =>
  I18n.translations?.[I18n.locale.split('-')[0]]
    ? I18n.locale
    : FALLBACK_LOCALE;

export const getLocaleLanguageCode = () => getAppLocale().split('-')[0];

const formattersByKey = new Map<string, Formatters>();

// No store yet (app start, unit tests) means no user currency.
const getStoreUserCurrency = (): string | undefined => {
  try {
    return selectCurrentCurrency(ReduxService.store.getState());
  } catch {
    return undefined;
  }
};

/**
 * Returns formatters memoized per locale and user currency. Safe to call
 * outside React; prefer {@link useFormatters} in components.
 *
 * @param locale - Defaults to the app language with the device region ("en-DE").
 * @param userCurrency - The currency picked in Settings. Amounts in any other
 * currency name it (`US$`) when their sign is shared. Defaults to the store's.
 */
export function getFormatters(
  locale: string = getFormattingLocale(),
  userCurrency: string | undefined = getStoreUserCurrency(),
): Formatters {
  const key = `${locale}|${userCurrency ?? ''}`;
  let formatters = formattersByKey.get(key);
  if (!formatters) {
    // Without a user currency nothing can name a shared sign, so keep Intl's default (CA$).
    formatters = createFormatters(
      userCurrency
        ? { locale, currencyDisplay: 'narrowSymbol', userCurrency }
        : { locale },
    );
    formattersByKey.set(key, formatters);
  }
  return formatters;
}

const noStoreSubscribe = (): (() => void) => () => undefined;

function useUserCurrency(): string | undefined {
  const store = useContext(ReactReduxContext)?.store;
  const subscribe = useCallback(
    (listener: () => void) =>
      store ? store.subscribe(listener) : noStoreSubscribe(),
    [store],
  );
  return useSyncExternalStore(subscribe, () =>
    store ? selectCurrentCurrency(store.getState()) : undefined,
  );
}

export function useFormatters(): Formatters {
  return getFormatters(useFormattingLocale(), useUserCurrency());
}
