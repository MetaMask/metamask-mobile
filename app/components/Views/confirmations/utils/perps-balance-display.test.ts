import { strings } from '../../../../../locales/i18n';
import { formatPerpsBalanceText } from './perps-balance-display';

describe('formatPerpsBalanceText', () => {
  it('returns the localized unavailable text when status is unavailable', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: undefined, status: 'unavailable' },
        {
          fallback: '--',
          formatAvailable: (amount) => `Available: ${amount}`,
        },
      ),
    ).toBe(strings('transactions.unavailable'));
  });

  it('returns undefined when loading without a fallback', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: undefined, status: 'loading' },
        {
          formatAvailable: (amount) => `Available: ${amount}`,
        },
      ),
    ).toBeUndefined();
  });

  it('uses the fallback when loading with a fallback', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: undefined, status: 'loading' },
        { fallback: '--' },
      ),
    ).toBe('--');
  });

  it('passes the fallback through formatAvailable when provided', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: undefined, status: 'loading' },
        {
          fallback: '--',
          formatAvailable: (amount) => `Available: ${amount}`,
        },
      ),
    ).toBe('Available: --');
  });

  it('returns the formatted amount when loaded without formatAvailable', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: '$50.38', status: 'loaded' },
        { fallback: '--' },
      ),
    ).toBe('$50.38');
  });

  it('formats the loaded amount with formatAvailable when provided', () => {
    expect(
      formatPerpsBalanceText(
        { formatted: '$50.38', status: 'loaded' },
        {
          formatAvailable: (amount) => `Available: ${amount}`,
        },
      ),
    ).toBe('Available: $50.38');
  });
});
