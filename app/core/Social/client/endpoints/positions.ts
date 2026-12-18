import type { FeedItem, Pagination } from '../types';
export interface FetchTokenPositionsOptions {
  assetId: string;
  page?: number;
}

/** Both holder rankings return feed rows, but use numbered pagination. */
export interface LargestPositionsResponse {
  items: FeedItem[];
  pagination: Pagination;
}

export interface FetchOpenPositionForAssetOptions {
  walletAddress: string;
  assetId: string;
}

export interface OpenPositionPnl {
  pnlStatus: 'ready' | 'in-progress';
  isOpen: boolean;
  positionAmount: number;
  boughtUsd: number;
  soldUsd: number;
  realizedPnl: number;
  costBasis: number;
  currentValueUSD?: number | null;
  pnlValueUsd?: number | null;
  pnlPercent?: number | null;
}

export function validatePnl(pnl: OpenPositionPnl | null): OpenPositionPnl {
  if (
    (pnl?.pnlStatus !== 'ready' && pnl?.pnlStatus !== 'in-progress') ||
    typeof pnl.isOpen !== 'boolean' ||
    ![
      pnl.positionAmount,
      pnl.boughtUsd,
      pnl.soldUsd,
      pnl.realizedPnl,
      pnl.costBasis,
    ].every(Number.isFinite) ||
    ![pnl.currentValueUSD, pnl.pnlValueUsd, pnl.pnlPercent].every(
      (value) => value == null || Number.isFinite(value),
    )
  ) {
    throw new TypeError('Malformed Social position PnL');
  }
  return pnl;
}
