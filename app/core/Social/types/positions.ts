import type { AuthorComment } from './engagement';

export const INSIDER_POSITION_FLAG = 'insider';
export const DEVELOPER_POSITION_FLAG = 'developer';
export const UNSUPPORTED_TOKEN_POSITION_FLAG = 'unsupported-token';

export type TradeAction = 'opened' | 'added' | 'reduced' | 'closed';

interface PerpFields {
  perpPositionType?: 'long' | 'short' | null;
  perpLeverage?: number | null;
}

export type Trade = PerpFields & {
  direction: 'buy' | 'sell';
  intent: 'enter' | 'exit';
  action?: TradeAction;
  category?: string;
  classification?: 'spot' | 'perp' | 'send' | 'receive' | null;
  tokenAmount: number;
  usdCost: number;
  marketCap?: number | null;
  timestamp: number;
  /** Opaque public trade ID, not the on-chain hash accepted on writes. */
  transactionHash: string;
  comment?: AuthorComment | null;
  /** Most recent first. Older deployments only return `comment`. */
  comments?: AuthorComment[];
};

export type Position = PerpFields & {
  positionId: string;
  /** Set on trader routes, not necessarily on shared feeds. */
  profileId?: string;
  tokenSymbol: string;
  tokenName: string;
  tokenAddress: string;
  tokenImageUrl?: string | null;
  chain: string;
  positionAmount: number;
  /** Prefer the server verdict over checking the amount for zero. */
  isOpen?: boolean;
  flags?: string[] | null;
  // Older API versions serialized incomplete USD stats as null.
  boughtUsd: number | null;
  soldUsd: number | null;
  realizedPnl: number | null;
  costBasis: number | null;
  trades: Trade[];
  lastTradeAt: number;
  copyCount?: number;
  currentValueUSD?: number | null;
  positionValueUSD?: number | null;
  pnlValueUsd?: number | null;
  pnlPercent?: number | null;
  /** Not derivable from current leverage when fills used different leverage. */
  positionAmountWithLeverage?: number | null;
  marginUsd?: number | null;
  costBasisWithLeverage?: number | null;
};

export interface Pagination {
  hasMore: boolean;
  nextPage?: number;
}

export interface PositionsResponse {
  positions: Position[];
  pagination: Pagination;
  /** ISO timestamp on the enriched v2 open positions route. */
  computedAt?: string | null;
}

export interface FetchPositionByIdOptions {
  positionId: string;
}

export interface FetchPositionsOptions {
  addressOrId: string;
  chain?: string;
  /** Only the v1 closed positions route accepts sort. */
  sort?: 'value' | 'latest';
  limit?: number;
  page?: number;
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
