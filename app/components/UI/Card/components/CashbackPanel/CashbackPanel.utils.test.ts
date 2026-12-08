import { formatClaimAmount, getCashbackBalance } from './CashbackPanel.utils';

describe('getCashbackBalance', () => {
  it('returns the full accrued balance, with no $5 steps', () => {
    expect(getCashbackBalance('12.30')).toBe(12.3);
    expect(getCashbackBalance('2.30')).toBe(2.3);
    expect(getCashbackBalance(15)).toBe(15);
  });

  it.each([undefined, '', 'abc', '-3'])(
    'treats %p as an empty balance',
    (balance) => {
      expect(getCashbackBalance(balance)).toBe(0);
    },
  );
});

describe('formatClaimAmount', () => {
  it('formats with two decimals', () => {
    expect(formatClaimAmount(10)).toBe('10.00');
  });

  it('rounds down so the claim never exceeds the balance', () => {
    expect(formatClaimAmount(10.009)).toBe('10.00');
  });
});
