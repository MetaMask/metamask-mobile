import infuraCurrencies from './infura-conversion.json';
import { isCryptoDisplayCurrency } from './isCryptoDisplayCurrency';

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
