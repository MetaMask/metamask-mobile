import {
  MoneyUpsellKind,
  formatUpsellAmount,
  getBreakEvenBalance,
  getMoneyUpsell,
} from './MoneyUpsellMessage.utils';

const baseParams = {
  moneyBalance: 0,
  stablecoinsElsewhere: 5000,
  apyDecimal: 0.07,
  positions: [],
  membershipAnnualPrice: 61.95,
};

describe('getBreakEvenBalance', () => {
  it('divides the annual price by the APY', () => {
    expect(getBreakEvenBalance(61.95, 0.07)).toBe(885);
  });

  it('rounds up to a whole dollar', () => {
    expect(getBreakEvenBalance(61.95, 0.041)).toBe(1511);
  });
});

describe('formatUpsellAmount', () => {
  it('shows whole amounts without cents', () => {
    expect(formatUpsellAmount(885)).toBe('+$885');
  });

  it('keeps cents and groups thousands', () => {
    expect(formatUpsellAmount(1234.5)).toBe('+$1,234.50');
  });
});

describe('getMoneyUpsell', () => {
  it('asks for the full break-even amount when Money is empty', () => {
    expect(getMoneyUpsell(baseParams)).toEqual({
      kind: MoneyUpsellKind.PayForItself,
      amount: '+$885',
    });
  });

  it('asks for the gap when Money holds some funds', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 648.86,
        positions: [{ current_value_usd: '648.86', current_apy: '0.07' }],
      }),
    ).toEqual({
      kind: MoneyUpsellKind.PayForItself,
      amount: '+$236.14',
    });
  });

  it('shows yearly earnings when Money is above break-even', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 1000,
        positions: [{ current_value_usd: '1000', current_apy: '0.07' }],
        stablecoinsElsewhere: 16384.34,
      }),
    ).toEqual({ kind: MoneyUpsellKind.EarnMore, amount: '+$1,146.90/y' });
  });

  it('shows yearly earnings when stablecoins elsewhere cannot cover the gap', () => {
    expect(
      getMoneyUpsell({ ...baseParams, stablecoinsElsewhere: 600 }),
    ).toEqual({ kind: MoneyUpsellKind.EarnMore, amount: '+$42/y' });
  });

  it('asks to add funds when there are no stablecoins and Money is empty', () => {
    expect(getMoneyUpsell({ ...baseParams, stablecoinsElsewhere: 0 })).toEqual({
      kind: MoneyUpsellKind.AddFunds,
    });
  });

  it('shows nothing when there are no stablecoins and Money holds funds', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 50,
        stablecoinsElsewhere: 0,
      }),
    ).toBeUndefined();
  });

  it('shows nothing while the Money balance loads', () => {
    expect(
      getMoneyUpsell({ ...baseParams, moneyBalance: undefined }),
    ).toBeUndefined();
  });

  it('shows nothing while the APY is unavailable', () => {
    expect(
      getMoneyUpsell({ ...baseParams, apyDecimal: undefined }),
    ).toBeUndefined();
  });

  it('counts each vault at its own rate and excludes uninvested Money', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 500,
        positions: [
          { current_value_usd: '100', current_apy: '0.035' },
          { current_value_usd: '200', current_apy: '0.07' },
        ],
      }),
    ).toEqual({ kind: MoneyUpsellKind.PayForItself, amount: '+$635' });
  });

  it('skips break-even when a funded position has no usable rate', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 500,
        positions: [{ current_value_usd: '500', current_apy: '' }],
      }),
    ).toEqual({ kind: MoneyUpsellKind.EarnMore, amount: '+$350/y' });
  });

  it('shows yearly earnings when the membership price is unavailable', () => {
    expect(
      getMoneyUpsell({ ...baseParams, membershipAnnualPrice: undefined }),
    ).toEqual({ kind: MoneyUpsellKind.EarnMore, amount: '+$350/y' });
  });

  it('skips pay-for-itself when the gap rounds to zero', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 884.996,
        positions: [{ current_value_usd: '884.996', current_apy: '0.07' }],
      }),
    ).toEqual({
      kind: MoneyUpsellKind.EarnMore,
      amount: '+$350/y',
    });
  });

  it('falls back when yearly earnings round to zero', () => {
    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 0,
        stablecoinsElsewhere: 0.05,
      }),
    ).toEqual({ kind: MoneyUpsellKind.AddFunds });

    expect(
      getMoneyUpsell({
        ...baseParams,
        moneyBalance: 50,
        stablecoinsElsewhere: 0.05,
      }),
    ).toBeUndefined();
  });
});
