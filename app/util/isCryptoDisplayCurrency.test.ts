import { createFormatters } from '@metamask/client-utils';
import infuraCurrencies from './infura-conversion.json';
import {
  formatDisplayCurrencyAmount,
  isCryptoDisplayCurrency,
} from './isCryptoDisplayCurrency';

describe('formatDisplayCurrencyAmount', () => {
  const formatters = createFormatters({ locale: 'en' });

  it.each([
    [0.0626, 'eth', '0.0626 ETH'],
    [0.00000012, 'eth', '<0.00001 ETH'],
    [1234.5678, 'ETH', '1,234.5678 ETH'],
    [0.004, 'btc', '0.004 BTC'],
  ])('formats %s in crypto currency %s as a token', (value, code, expected) => {
    expect(formatDisplayCurrencyAmount(formatters, value, code)).toBe(expected);
  });

  it.each([
    [800, 'eur', '€800.00'],
    [1206.43334, 'usd', '$1,206.43'],
  ])('formats %s in fiat currency %s as money', (value, code, expected) => {
    expect(formatDisplayCurrencyAmount(formatters, value, code)).toBe(expected);
  });

  it('follows the locale for a crypto currency', () => {
    const deFormatters = createFormatters({ locale: 'de' });

    expect(formatDisplayCurrencyAmount(deFormatters, 0.004, 'eth')).toBe(
      '0,004 ETH',
    );
  });
});

describe('isCryptoDisplayCurrency', () => {
  it.each(['btc', 'ETH', 'xlm', 'Dot'])('returns true for %s', (code) => {
    expect(isCryptoDisplayCurrency(code)).toBe(true);
  });

  it.each(['usd', 'EUR', 'gbp', 'jpy', 'usdc'])(
    'returns false for %s',
    (code) => {
      expect(isCryptoDisplayCurrency(code)).toBe(false);
    },
  );

  it('only flags codes that are display currency options', () => {
    const optionCodes = infuraCurrencies.objects.map(({ quote }) => quote.code);
    const flagged = optionCodes.filter(isCryptoDisplayCurrency);

    expect(flagged.sort()).toStrictEqual([
      'bch',
      'bnb',
      'btc',
      'dot',
      'eos',
      'eth',
      'ltc',
      'xlm',
      'xrp',
    ]);
  });
});
