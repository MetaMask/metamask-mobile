import { strings } from '../../../../../locales/i18n';

export type PerpsFormattedBalance =
  | { formatted: string; status: 'loaded' }
  | { status: 'loading' }
  | { status: 'unavailable' };

export type PerpsBalanceStatus = PerpsFormattedBalance['status'];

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
  switch (balance.status) {
    case 'unavailable':
      return strings('transactions.unavailable');
    case 'loaded':
      return formatAvailable
        ? formatAvailable(balance.formatted)
        : balance.formatted;
    case 'loading':
      if (fallback === undefined) {
        return undefined;
      }
      return formatAvailable ? formatAvailable(fallback) : fallback;
  }
}
