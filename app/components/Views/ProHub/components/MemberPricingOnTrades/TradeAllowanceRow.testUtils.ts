import type { TradeAllowanceItem } from '../../ProHub.constants';

export const currencyItem = (
  overrides: Partial<TradeAllowanceItem> = {},
): TradeAllowanceItem => ({
  id: 'swaps',
  used: 0,
  allowance: 500,
  kind: 'currency',
  ...overrides,
});

export const countItem = (
  overrides: Partial<TradeAllowanceItem> = {},
): TradeAllowanceItem => ({
  id: 'predict',
  used: 0,
  allowance: 1,
  kind: 'count',
  ...overrides,
});
