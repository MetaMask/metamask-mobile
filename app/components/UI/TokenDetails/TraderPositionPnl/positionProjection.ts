import type {
  OpenPositionPnl as SocialOpenPositionPnl,
  Position,
} from '#app/core/Social';
import type { OpenPositionPnl, TraderPosition } from './types';

export class TraderPositionMalformedError extends Error {
  constructor() {
    super('Social position response was malformed');
    this.name = 'TraderPositionMalformedError';
  }
}

const requireNumber = (value: number | null): number => {
  if (value === null || !Number.isFinite(value)) {
    throw new TraderPositionMalformedError();
  }
  return value;
};

const nullableNumber = (value?: number | null): number | null =>
  value == null ? null : requireNumber(value);

/** The shared position can have incomplete USD stats. Never do PnL math on them. */
export const toTraderPosition = (
  value: Position | null,
): TraderPosition | null => {
  if (value === null) {
    return null;
  }
  if (
    ![
      value.positionId,
      value.tokenSymbol,
      value.tokenAddress,
      value.chain,
    ].every((field) => typeof field === 'string' && field.length > 0) ||
    !Array.isArray(value.trades) ||
    (value.isOpen != null && typeof value.isOpen !== 'boolean') ||
    (value.perpPositionType != null &&
      value.perpPositionType !== 'short' &&
      value.perpPositionType !== 'long')
  ) {
    throw new TraderPositionMalformedError();
  }
  return {
    positionId: value.positionId,
    tokenSymbol: value.tokenSymbol,
    tokenName: typeof value.tokenName === 'string' ? value.tokenName : '',
    tokenAddress: value.tokenAddress,
    chain: value.chain,
    isOpen: value.isOpen !== false,
    positionAmount: requireNumber(value.positionAmount),
    costBasis: requireNumber(value.costBasis),
    currentValueUSD: nullableNumber(value.currentValueUSD),
    realizedPnl: requireNumber(value.realizedPnl),
    pnlValueUsd: nullableNumber(value.pnlValueUsd),
    pnlPercent: nullableNumber(value.pnlPercent),
    boughtUsd: requireNumber(value.boughtUsd),
    soldUsd: requireNumber(value.soldUsd),
    perpPositionType: value.perpPositionType ?? null,
    perpLeverage: nullableNumber(value.perpLeverage),
    positionAmountWithLeverage: nullableNumber(
      value.positionAmountWithLeverage,
    ),
    costBasisWithLeverage: nullableNumber(value.costBasisWithLeverage),
    marginUsd: nullableNumber(value.marginUsd),
    trades: value.trades.map((trade) => ({
      timestamp: requireNumber(trade?.timestamp),
    })),
    lastTradeAt: requireNumber(value.lastTradeAt),
    tokenImageUrl:
      typeof value.tokenImageUrl === 'string' ? value.tokenImageUrl : null,
  };
};

export const toOpenPositionPnl = (
  pnl: SocialOpenPositionPnl | null,
): OpenPositionPnl | null =>
  pnl && {
    ...pnl,
    currentValueUSD: pnl.currentValueUSD ?? null,
    pnlValueUsd: pnl.pnlValueUsd ?? null,
    pnlPercent: pnl.pnlPercent ?? null,
  };
