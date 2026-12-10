import { toWei } from '@metamask/utils';

import {
  addCurrencySymbol,
  balanceToFiat,
  renderFiat,
  renderFiatAddition,
  weiToFiat,
} from './bigint';

describe('Number utils :: weiToFiat', () => {
  it('weiToFiat', () => {
    const wei = toWei('1');
    expect(weiToFiat(wei, 1, 'usd')).toBe('$1.00');
    expect(weiToFiat(wei, 0.5, 'usd')).toBe('$0.50');
    expect(weiToFiat(wei, 0.1, 'usd')).toBe('$0.10');
  });

  it('converts number-typed wei correctly instead of returning zero', () => {
    const weiAsNumber = Number(toWei('1'));
    expect(weiToFiat(weiAsNumber, 1, 'usd')).toBe('$1.00');
    expect(weiToFiat(weiAsNumber, 0.5, 'usd')).toBe('$0.50');
  });

  it('returns zero fiat for zero wei', () => {
    expect(weiToFiat(0n, 1, 'usd')).toBe('$0.00');
    expect(weiToFiat(0, 1, 'usd')).toBe('$0.00');
  });

  it('returns undefined when conversionRate is falsy', () => {
    expect(weiToFiat(toWei('1'), null, 'usd')).toBeUndefined();
    expect(weiToFiat(toWei('1'), 0, 'usd')).toBeUndefined();
  });

  it('returns zero fiat for NaN wei instead of throwing', () => {
    expect(weiToFiat(NaN, 1, 'usd')).toBe('$0.00');
  });

  it('returns zero fiat for Infinity wei instead of throwing', () => {
    expect(weiToFiat(Infinity, 1, 'usd')).toBe('$0.00');
    expect(weiToFiat(-Infinity, 1, 'usd')).toBe('$0.00');
  });
});

describe('Number utils :: balanceToFiat', () => {
  it('balanceToFiat', () => {
    expect(balanceToFiat(0.1, 0.1, 0.1, 'usd')).toBe('$0.00');
    expect(balanceToFiat(0.0001, 0.1, 0.1, 'usd')).toBe('$0.00');
  });

  it('returns undefined when conversionRate is undefined', () => {
    expect(balanceToFiat(0.1, undefined, 0.1, 'usd')).toBeUndefined();
  });

  it('returns formatted string when conversionRate is null (loading state)', () => {
    expect(balanceToFiat(0.1, null, 0.1, 'usd')).toBe('$0.00');
  });

  it('returns formatted string when conversionRate is 0', () => {
    expect(balanceToFiat(0.1, 0, 0.1, 'usd')).toBe('$0.00');
  });
});

describe('Number utils :: addCurrencySymbol', () => {
  it('formats currency amounts', () => {
    expect(addCurrencySymbol(0.1, 'usd')).toBe('$0.10');
    expect(addCurrencySymbol(0.0001, 'usd')).toBe('$0.00');
    expect(addCurrencySymbol(0.0001, 'usd', true)).toBe('$0.0001');
    expect(addCurrencySymbol(0.000101, 'usd', true)).toBe('$0.000101');
  });
});

describe('Number utils :: addCurrencySymbol with useSubscriptNotation', () => {
  it('formats very small USD amount with subscript notation', () => {
    expect(addCurrencySymbol(0.00000614, 'usd', false, true)).toBe('$0.0₅614');
  });

  it('formats very small amount for non-symbol currency', () => {
    expect(addCurrencySymbol(0.00000614, 'xyz', false, true)).toBe(
      '0.0₅614 xyz',
    );
  });

  it('falls back to normal formatting when number is not small enough', () => {
    expect(addCurrencySymbol(0.01, 'usd', false, true)).toBe('$0.01');
  });

  it('does not apply subscript when useSubscriptNotation is false', () => {
    expect(addCurrencySymbol(0.00000614, 'usd', false, false)).toBe('$0.00');
  });

  it('handles negative very small amounts with subscript notation', () => {
    expect(addCurrencySymbol(-0.00000614, 'usd', false, true)).toBe(
      '-$0.0₅614',
    );
  });
});

describe('Number utils :: renderFiat', () => {
  it('renderFiat', () => {
    expect(renderFiat(0.1, 'usd')).toBe('$0.1');
    expect(renderFiat(0.0010000001, 'usd')).toBe('$0.001');
  });

  it('places the minus before the currency symbol for negative amounts', () => {
    expect(renderFiat(-5, 'usd')).toBe('-$5');
    expect(renderFiat(-0.5, 'usd')).toBe('-$0.5');
  });
});

describe('Number utils :: renderFiatAddition', () => {
  it('adds transfer and fee with known currency symbol', () => {
    expect(renderFiatAddition(1.5, 0.5, 'usd')).toBe('$2');
  });
  it('returns minimal unit string for very small positive sums', () => {
    expect(renderFiatAddition(0.000001, 0.000002, 'usd')).toBe('$< 0.00001');
  });
  it('rounds to the specified decimal places', () => {
    expect(renderFiatAddition(1.123456, 0, 'usd', 3)).toBe('$1.123');
  });
  it('falls back to currency code suffix for unknown currencies', () => {
    expect(renderFiatAddition(10, 5, 'xyz')).toBe('15 xyz');
  });
  it('handles zero values', () => {
    expect(renderFiatAddition(0, 0, 'usd')).toBe('$0');
  });
});
