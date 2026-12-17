import {
  PERPS_EVENT_PROPERTY,
  type PerpsAccountSummary,
  type Position,
} from '@metamask/perps-controller';

/**
 * Margin ratio and account leverage of the cross account, for margin health
 * events. A value the summary cannot compute yet is left out.
 *
 * @param summary - The live cross margin summary.
 * @returns The `margin_ratio` and `account_leverage` properties.
 */
export const getCrossMarginSummaryProperties = ({
  accountRatio,
  accountLeverage,
}: Pick<PerpsAccountSummary, 'accountRatio' | 'accountLeverage'>): Record<
  string,
  number
> => ({
  ...(accountRatio !== undefined && {
    [PERPS_EVENT_PROPERTY.MARGIN_RATIO]: accountRatio,
  }),
  ...(accountLeverage !== undefined && {
    [PERPS_EVENT_PROPERTY.ACCOUNT_LEVERAGE]: accountLeverage,
  }),
});

/**
 * Total notional of the account's cross and of its isolated positions.
 *
 * @param positions - The account's open positions.
 * @returns The `cross_notional_usd` and `isolated_notional_usd` properties.
 */
export const getMarginTypeNotionalProperties = (
  positions: Position[],
): Record<string, number> => {
  let crossNotional = 0;
  let isolatedNotional = 0;
  for (const position of positions) {
    const notional = Math.abs(Number.parseFloat(position.positionValue));
    if (!Number.isFinite(notional)) {
      continue;
    }
    if (position.leverage?.type === 'cross') {
      crossNotional += notional;
    } else {
      isolatedNotional += notional;
    }
  }
  return {
    [PERPS_EVENT_PROPERTY.CROSS_NOTIONAL_USD]: crossNotional,
    [PERPS_EVENT_PROPERTY.ISOLATED_NOTIONAL_USD]: isolatedNotional,
  };
};
