import type { Position } from '@metamask/social-controllers';

/**
 * Typed fixture for a Core social open position. Defaults to an ETH long on
 * Hyperliquid; pass overrides to change any field.
 *
 * @param overrides - Fields to replace on the default position.
 * @returns A social `Position`.
 */
export const mockSocialOpenPosition = (
  overrides: Partial<Position> = {},
): Position => ({
  positionId: 'social-eth-long',
  tokenSymbol: 'ETH',
  tokenName: 'Ethereum',
  tokenAddress: 'ETH',
  chain: 'hyperliquid',
  positionAmount: 1,
  isOpen: true,
  boughtUsd: 2500,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 2500,
  trades: [],
  lastTradeAt: 1_700_000_000,
  perpPositionType: 'long',
  perpLeverage: 3,
  ...overrides,
});
