import { strings } from '../../../../../locales/i18n';

export type PerpsBalanceStatus = 'loaded' | 'loading' | 'unavailable';

export interface PerpsFormattedBalance {
  formatted: string | undefined;
  status: PerpsBalanceStatus;
}

export interface FormatPerpsBalanceOptions {
  fallback?: string;
  formatAvailable?: (amount: string) => string;
}

/**
 * Formats a Perps balance for display, returning the localized unavailable
 * string when `status` is `'unavailable'` and `fallback` while loading.
 *
 * @param balance - Structured balance state from a Perps balance hook.
 * @param options - Optional fallback when loading and formatter when loaded.
 * @returns Display text, or `undefined` when loading without a fallback.
 */
export function formatPerpsBalanceText(
  balance: PerpsFormattedBalance,
  options: FormatPerpsBalanceOptions & { fallback: string },
): string;
export function formatPerpsBalanceText(
  balance: PerpsFormattedBalance,
  options?: FormatPerpsBalanceOptions,
): string | undefined;
export function formatPerpsBalanceText(
  balance: PerpsFormattedBalance,
  { fallback, formatAvailable }: FormatPerpsBalanceOptions = {},
): string | undefined {
  if (balance.status === 'unavailable') {
    return strings('transactions.unavailable');
  }

  const amount = balance.formatted ?? fallback;
  if (amount === undefined) {
    return undefined;
  }

  return formatAvailable ? formatAvailable(amount) : amount;
}
