import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import {
  deriveOrderSizing,
  getMaxAllowedAmountAtExecutionPrice,
  getPayWithTokenDepositAmount,
  getPayWithTokenQuoteAmount,
  getProspectiveExecutionPrice,
  getReduceOnlyMaxUsdAmount,
  getTriggerMarketSlippageCapPrice,
} from './orderSizing';

describe('deriveOrderSizing', () => {
  const base = {
    amount: '100',
    marketPrice: 90000,
    markPrice: 90050,
    leverage: 5,
    szDecimals: 3,
    isLoadingMarketData: false,
  };

  it('uses the market price as the effective price for market orders', () => {
    // Arrange / Act
    const result = deriveOrderSizing({ ...base, orderType: 'market' });

    // Assert
    expect(result.effectivePrice).toBe(90000);
    expect(result.positionSize).not.toBe(PERPS_CONSTANTS.FallbackDataDisplay);
    expect(result.marginRequired).toBeDefined();
  });

  it('uses a valid limit price as the effective price for limit orders', () => {
    // Arrange / Act
    const result = deriveOrderSizing({
      ...base,
      orderType: 'limit',
      limitPrice: '80000',
    });

    // Assert
    expect(result.effectivePrice).toBe(80000);
  });

  it('falls back to the market price when a limit order has no/zero limit price', () => {
    // Arrange / Act
    const result = deriveOrderSizing({
      ...base,
      orderType: 'limit',
      limitPrice: '0',
    });

    // Assert
    expect(result.effectivePrice).toBe(90000);
  });

  it('returns the fallback position size and no margin while market data loads', () => {
    // Arrange / Act
    const result = deriveOrderSizing({
      ...base,
      orderType: 'market',
      isLoadingMarketData: true,
    });

    // Assert
    expect(result.positionSize).toBe(PERPS_CONSTANTS.FallbackDataDisplay);
    expect(result.marginRequired).toBeUndefined();
  });

  it('sizes and margins an exact base size instead of deriving one from the amount', () => {
    // Arrange: $331.67 at 81,690 derives 0.00407 (the size covering the
    // amount); an order-book row of 0.00406 must keep its own size.
    const input = {
      ...base,
      amount: '331.67',
      orderType: 'limit' as const,
      limitPrice: '81690',
      szDecimals: 5,
    };

    // Act
    const derived = deriveOrderSizing(input);
    const exact = deriveOrderSizing({ ...input, size: '0.00406' });

    // Assert
    expect(derived.positionSize).toBe('0.00407');
    expect(exact.positionSize).toBe('0.00406');
    // 0.00406 x 81,690 / 5x leverage
    expect(exact.marginRequired).toBe('66.33');
  });

  it('returns no margin when the amount is empty', () => {
    // Arrange / Act
    const result = deriveOrderSizing({
      ...base,
      amount: '',
      orderType: 'market',
    });

    // Assert
    expect(result.marginRequired).toBeUndefined();
  });

  it('uses the mark price (not market price) as the margin basis for market orders', () => {
    // Arrange / Act: with a distinct markPrice, margin reflects the oracle basis
    const withMark = deriveOrderSizing({
      ...base,
      orderType: 'market',
      markPrice: 100000,
    });
    const withoutMark = deriveOrderSizing({
      ...base,
      orderType: 'market',
      markPrice: 90000,
    });

    // Assert
    expect(withMark.marginRequired).not.toBe(withoutMark.marginRequired);
  });

  it('falls back to default size decimals when szDecimals is null', () => {
    // Arrange / Act
    const result = deriveOrderSizing({
      ...base,
      orderType: 'market',
      szDecimals: null,
    });

    // Assert
    expect(result.positionSize).not.toBe(PERPS_CONSTANTS.FallbackDataDisplay);
  });

  it('uses the limit price as the effective price for trigger-limit orders', () => {
    const result = deriveOrderSizing({
      ...base,
      orderType: 'stop_limit',
      limitPrice: '88000',
      triggerPrice: '91000',
    });

    expect(result.effectivePrice).toBe(88000);
  });

  it('uses the trigger price as the effective price for trigger-market orders', () => {
    const result = deriveOrderSizing({
      ...base,
      orderType: 'take_profit_market',
      triggerPrice: '87000',
      limitPrice: '80000',
    });

    expect(result.effectivePrice).toBe(87000);
  });

  it('uses the slippage cap when calculating trigger-market margin', () => {
    const result = deriveOrderSizing({
      ...base,
      amount: '1000',
      orderType: 'stop_market',
      triggerPrice: '90000',
      isBuy: true,
      maxSlippageBps: 1000,
    });
    const unbuffered = deriveOrderSizing({
      ...base,
      amount: '1000',
      orderType: 'stop_market',
      triggerPrice: '90000',
      isBuy: true,
    });

    expect(result.effectivePrice).toBe(90000);
    expect(result.marginRequired).toBeDefined();
    expect(unbuffered.marginRequired).toBeDefined();
    expect(Number(result.marginRequired)).toBeGreaterThan(
      Number(unbuffered.marginRequired),
    );
  });

  it('falls back to the market price when a trigger-market order has no trigger', () => {
    const result = deriveOrderSizing({
      ...base,
      orderType: 'stop_market',
      triggerPrice: '0',
      maxSlippageBps: 1000,
    });

    expect(result.effectivePrice).toBe(90000);
    expect(result.marginRequired).toBeDefined();
  });
});

describe('getTriggerMarketSlippageCapPrice', () => {
  it('calculates a buy-side cap and applies venue precision', () => {
    expect(
      getTriggerMarketSlippageCapPrice({
        triggerPrice: '90000',
        isBuy: true,
        maxSlippageBps: 1000,
        szDecimals: 3,
      }),
    ).toBe(99000);
  });

  it('calculates a sell-side cap', () => {
    expect(
      getTriggerMarketSlippageCapPrice({
        triggerPrice: '90000',
        isBuy: false,
        maxSlippageBps: 1000,
        szDecimals: 3,
      }),
    ).toBe(81000);
  });
});

describe('getMaxAllowedAmountAtExecutionPrice', () => {
  it('reduces a buy maximum when the capped execution price is higher', () => {
    const uncapped = getMaxAllowedAmountAtExecutionPrice({
      spendableBalance: 1000,
      sizePrice: 90000,
      executionPrice: 90000,
      assetSzDecimals: 3,
      leverage: 5,
    });
    const capped = getMaxAllowedAmountAtExecutionPrice({
      spendableBalance: 1000,
      sizePrice: 90000,
      executionPrice: 99000,
      assetSzDecimals: 3,
      leverage: 5,
    });

    expect(capped).toBeLessThan(uncapped);
  });
});

describe('getProspectiveExecutionPrice', () => {
  it('prefers limit price for limit-execution types and trigger price for trigger-market', () => {
    expect(
      getProspectiveExecutionPrice({
        orderType: 'limit',
        limitPrice: '80000',
        triggerPrice: '91000',
        marketPrice: 90000,
      }),
    ).toBe(80000);
    expect(
      getProspectiveExecutionPrice({
        orderType: 'stop_market',
        limitPrice: '80000',
        triggerPrice: '91000',
        marketPrice: 90000,
      }),
    ).toBe(91000);
    expect(
      getProspectiveExecutionPrice({
        orderType: 'market',
        limitPrice: '80000',
        triggerPrice: '91000',
        marketPrice: 90000,
      }),
    ).toBe(90000);
  });
});

describe('getReduceOnlyMaxUsdAmount', () => {
  it('returns the USD notional of a long position', () => {
    const result = getReduceOnlyMaxUsdAmount({
      positionSize: '0.5',
      price: 90000,
    });

    expect(result).toBe(45000);
  });

  it('uses the absolute size of a short position', () => {
    const result = getReduceOnlyMaxUsdAmount({
      positionSize: '-1',
      price: 90000,
    });

    expect(result).toBe(90000);
  });

  it('returns 0 when size is missing, zero, or non-numeric', () => {
    expect(getReduceOnlyMaxUsdAmount({ price: 90000 })).toBe(0);
    expect(getReduceOnlyMaxUsdAmount({ positionSize: '0', price: 90000 })).toBe(
      0,
    );
    expect(
      getReduceOnlyMaxUsdAmount({ positionSize: 'abc', price: 90000 }),
    ).toBe(0);
  });

  it('returns 0 when price is missing or non-positive', () => {
    expect(getReduceOnlyMaxUsdAmount({ positionSize: '1', price: 0 })).toBe(0);
    expect(
      getReduceOnlyMaxUsdAmount({ positionSize: '1', price: Number.NaN }),
    ).toBe(0);
  });
});

describe('getPayWithTokenDepositAmount', () => {
  const base = {
    marginRequired: '3.39',
    estimatedFeesUsd: 0.06,
    maxSlippageBps: 300,
  };

  it('adds the slippage buffer and fees to the margin for market orders', () => {
    // Arrange / Act
    const result = getPayWithTokenDepositAmount({
      ...base,
      orderType: 'market',
    });

    // Assert: 3.39 * 1.03 + 0.06 = 3.5517, rounded up to cents
    expect(result).toBe('3.56');
  });

  it('adds only fees for limit orders, whose margin is already at the limit price', () => {
    // Arrange / Act
    const result = getPayWithTokenDepositAmount({
      ...base,
      orderType: 'limit',
    });

    // Assert
    expect(result).toBe('3.45');
  });

  it('adds only fees for trigger-market orders, whose margin already includes slippage', () => {
    // Arrange / Act
    const result = getPayWithTokenDepositAmount({
      ...base,
      orderType: 'stop_market',
    });

    // Assert
    expect(result).toBe('3.45');
  });

  it('rounds up so the deposit never falls below margin plus headroom', () => {
    // Arrange / Act
    const result = getPayWithTokenDepositAmount({
      marginRequired: '10.001',
      estimatedFeesUsd: 0,
      maxSlippageBps: 0,
      orderType: 'market',
    });

    // Assert
    expect(result).toBe('10.01');
  });

  it.each([undefined, Number.NaN])(
    'returns an empty amount while the fee is unresolved (%s)',
    (estimatedFeesUsd) => {
      // Arrange / Act
      const result = getPayWithTokenDepositAmount({
        ...base,
        estimatedFeesUsd,
        orderType: 'limit',
      });

      // Assert: depositing margin alone would fail with insufficient margin
      expect(result).toBe('');
    },
  );

  it('returns an empty amount while margin is unknown', () => {
    // Arrange / Act
    const result = getPayWithTokenDepositAmount({
      ...base,
      marginRequired: undefined,
      orderType: 'market',
    });

    // Assert
    expect(result).toBe('');
  });
});

describe('getPayWithTokenQuoteAmount', () => {
  it('quotes the required deposit plus 1% headroom when nothing is quoted yet', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '14.9',
      quotedAmount: '',
    });

    // Assert: 14.9 * 1.01 = 15.049, rounded up to cents
    expect(result).toBe('15.05');
  });

  it('keeps the quoted amount while mark-price ticks move the required deposit within the headroom', () => {
    // Arrange
    const quotedAmount = getPayWithTokenQuoteAmount({
      requiredAmount: '14.9',
      quotedAmount: '',
    });

    // Act: required deposit values seen on consecutive mark ticks
    const results = ['14.93', '14.86', '14.87', '15.05'].map((requiredAmount) =>
      getPayWithTokenQuoteAmount({ requiredAmount, quotedAmount }),
    );

    // Assert
    expect(results).toStrictEqual(['15.05', '15.05', '15.05', '15.05']);
  });

  it('quotes again when the required deposit rises above the quoted amount', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '15.06',
      quotedAmount: '15.05',
    });

    // Assert: 15.06 * 1.01 = 15.2106, rounded up to cents
    expect(result).toBe('15.22');
  });

  it('keeps a quoted amount within twice the headroom above a lower required deposit', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '14.8',
      quotedAmount: '15.05',
    });

    // Assert: 15.05 <= 14.8 * 1.02 = 15.096
    expect(result).toBe('15.05');
  });

  it('quotes again when the required deposit drops more than twice the headroom below the quoted amount', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '14.7',
      quotedAmount: '15.05',
    });

    // Assert: 15.05 > 14.7 * 1.02, so re-quote at 14.7 * 1.01 = 14.847
    expect(result).toBe('14.85');
  });

  it('quotes the exact required deposit when headroom is not funded', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '14.9',
      quotedAmount: '',
      balanceUsd: '15.25',
      isExact: true,
    });

    // Assert
    expect(result).toBe('14.9');
  });

  it('keeps an exact quoted amount through small mark ticks', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '14.86',
      quotedAmount: '14.9',
      isExact: true,
    });

    // Assert
    expect(result).toBe('14.9');
  });

  it('caps the headroom at the pay token balance', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '16.1',
      quotedAmount: '',
      balanceUsd: '16.25',
    });

    // Assert
    expect(result).toBe('16.25');
  });

  it('never quotes less than the required deposit when the balance is short', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '17',
      quotedAmount: '',
      balanceUsd: '16.25',
    });

    // Assert
    expect(result).toBe('17');
  });

  it('returns an empty amount while the required deposit is unknown', () => {
    // Arrange / Act
    const result = getPayWithTokenQuoteAmount({
      requiredAmount: '',
      quotedAmount: '15.05',
    });

    // Assert
    expect(result).toBe('');
  });
});
