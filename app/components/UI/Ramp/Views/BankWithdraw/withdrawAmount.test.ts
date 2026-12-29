import BigNumber from 'bignumber.js';
import {
  convertEntry,
  formatMusd,
  getAmountProblem,
  toMusdAmount,
} from './withdrawAmount';

describe('toMusdAmount', () => {
  it.each([
    ['fiat at par', '620.13', 'fiat', '1', '620.13'],
    ['fiat at a rate, rounded down', '100', 'fiat', '5.67775', '17.61261'],
    ['mUSD, whatever the rate', '20.5', 'musd', '5.67775', '20.5'],
    ['mUSD before a rate is known', '20.5', 'musd', undefined, '20.5'],
    ['a trailing separator', '5.', 'fiat', '1', '5'],
  ] as const)('reads %s', (_name, value, entry, rate, expected) => {
    expect(toMusdAmount({ value, entry, rate })?.toFixed()).toBe(expected);
  });

  it.each([undefined, '0', 'not a rate'])(
    'has no answer for fiat with the rate %s',
    (rate) => {
      expect(
        toMusdAmount({ value: '10', entry: 'fiat', rate }),
      ).toBeUndefined();
    },
  );
});

describe('convertEntry', () => {
  it.each([
    ['fiat to mUSD', '100', 'fiat', '5.67775', '17.61'],
    ['mUSD to fiat', '17.61', 'musd', '5.67775', '99.98'],
    ['whole amounts without decimals', '20', 'fiat', '1', '20'],
    ['an empty amount before a rate is known', '0', 'fiat', undefined, '0'],
  ] as const)('turns %s', (_name, value, entry, rate, expected) => {
    expect(convertEntry({ value, entry, rate })).toBe(expected);
  });

  it('has no answer before a rate is known', () => {
    expect(
      convertEntry({ value: '10', entry: 'musd', rate: undefined }),
    ).toBeUndefined();
  });
});

describe('getAmountProblem', () => {
  const balance = new BigNumber('50');

  it.each([
    ['over the balance', '50.01', undefined, 'over_balance'],
    ['over the balance and too low', '50.01', 'too_low', 'over_balance'],
    ['the whole balance', '50', 'ok', undefined],
    ['refused as too low', '1', 'too_low', 'too_low'],
    ['nothing yet', '0', undefined, undefined],
  ] as const)('reads %s', (_name, musd, check, expected) => {
    expect(
      getAmountProblem({ musd: new BigNumber(musd), balance, check }),
    ).toBe(expected);
  });
});

describe('formatMusd', () => {
  it('rounds down, so it never shows more than there is', () => {
    expect(formatMusd(new BigNumber('2480.529'))).toBe('2,480.52');
  });
});
