import {
  calculateProgressPercent,
  formatAvailableValue,
  formatCurrencyAmount,
  formatTotalValue,
  formatUsedValue,
  getShownUsed,
  getUsed,
  toProgressPercent,
} from './TradeAllowanceRow.utils';
import { countItem, currencyItem } from './TradeAllowanceRow.testUtils';

describe('formatCurrencyAmount', () => {
  it('drops cents on a whole amount', () => {
    expect(formatCurrencyAmount(500)).toBe('$500');
  });

  it('keeps cents on a fractional amount', () => {
    expect(formatCurrencyAmount(64.34)).toBe('$64.34');
  });

  it('always shows cents when asked', () => {
    expect(formatCurrencyAmount(500, true)).toBe('$500.00');
  });

  it('groups thousands', () => {
    expect(formatCurrencyAmount(12000)).toBe('$12,000');
  });
});

describe('getUsed and getShownUsed', () => {
  it('returns the used amount', () => {
    expect(getUsed(currencyItem({ used: 120 }))).toBe(120);
  });

  it('counts an exhausted meter as fully spent', () => {
    expect(getUsed(currencyItem({ used: 0, exhausted: true }))).toBe(500);
  });

  it('never shows more than the allowance', () => {
    expect(getShownUsed(currencyItem({ used: 700 }))).toBe(500);
  });
});

describe('value formatters', () => {
  it('formats a used currency amount with cents', () => {
    expect(formatUsedValue(currencyItem({ used: 310 }))).toBe('$310.00');
  });

  it('formats a used count as a number', () => {
    expect(formatUsedValue(countItem({ used: 2, allowance: 3 }))).toBe('2');
  });

  it('formats a currency total with cents', () => {
    expect(formatTotalValue(currencyItem())).toBe('$500.00');
  });

  it('formats a count total with the singular and plural label', () => {
    expect(formatTotalValue(countItem())).toBe('1 trade');
    expect(formatTotalValue(countItem({ allowance: 3 }))).toBe('3 trades');
  });

  it('formats an available currency amount', () => {
    expect(formatAvailableValue(currencyItem())).toBe('$500 available');
  });

  it('formats an available count with the singular and plural label', () => {
    expect(formatAvailableValue(countItem())).toBe('1 trade available');
    expect(formatAvailableValue(countItem({ allowance: 3 }))).toBe(
      '3 trades available',
    );
  });
});

describe('calculateProgressPercent', () => {
  it('returns 0 when the allowance is 0', () => {
    expect(calculateProgressPercent(currencyItem({ allowance: 0 }))).toBe(0);
  });

  it('returns 0 when nothing is used', () => {
    expect(calculateProgressPercent(currencyItem())).toBe(0);
  });

  it('returns 100 at or above the allowance', () => {
    expect(calculateProgressPercent(currencyItem({ used: 500 }))).toBe(100);
    expect(calculateProgressPercent(currencyItem({ used: 600 }))).toBe(100);
  });

  it('returns 100 for an exhausted meter', () => {
    expect(calculateProgressPercent(currencyItem({ exhausted: true }))).toBe(
      100,
    );
  });

  it('rounds to the nearest percent', () => {
    expect(calculateProgressPercent(currencyItem({ used: 310 }))).toBe(62);
  });

  it('keeps a bar under 1% visible', () => {
    expect(calculateProgressPercent(currencyItem({ used: 0.5 }))).toBe(1);
  });

  it('stops at 99 just under the allowance', () => {
    expect(calculateProgressPercent(currencyItem({ used: 499.9 }))).toBe(99);
  });
});

describe('toProgressPercent', () => {
  it('gives the same bar for the same used and allowance on any screen', () => {
    expect(toProgressPercent(1, 1000)).toBe(
      calculateProgressPercent(currencyItem({ used: 1 })),
    );
    expect(toProgressPercent(499.99, 500)).toBe(
      calculateProgressPercent(currencyItem({ used: 499.99 })),
    );
  });

  it('shows at least 1% when some is used, and stops at 99% below the allowance', () => {
    expect(toProgressPercent(1, 1000)).toBe(1);
    expect(toProgressPercent(499.99, 500)).toBe(99);
  });

  it('returns 0 for no allowance and 100 when used reaches the allowance', () => {
    expect(toProgressPercent(10, 0)).toBe(0);
    expect(toProgressPercent(500, 500)).toBe(100);
  });
});
