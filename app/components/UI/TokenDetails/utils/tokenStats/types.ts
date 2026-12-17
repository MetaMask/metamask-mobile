import type { FungibleAssetPrice } from '@metamask/assets-controller';
import type { TokenMarketData } from '../../queries/tokenMarketData';

/** The slice of `useTokenMarketData`'s result the stats read, in the selected currency. */
export type TokenStatsMarketData =
  | (Pick<
      TokenMarketData,
      | 'marketCap'
      | 'dilutedMarketCap'
      | 'liquidity'
      | 'totalVolume'
      | 'high1d'
      | 'low1d'
      | 'circulatingSupply'
      | 'price'
    > &
      Partial<Pick<FungibleAssetPrice, 'usdPrice'>>)
  | null;

/**
 * Every stat as a plain, unformatted reading, with each source's priority
 * already applied.
 *
 * Deliberately free of vendor payload types: `resolveTokenStats` is the only
 * place that knows the shape of the market and security responses, and
 * `formatTokenStats` only ever sees this. That leaves a seam between the two
 * where a fresher source (the launchpad stream) can replace a field without
 * either side changing.
 *
 * `null` means the reading is absent, which formats to the gray dash.
 */
export interface RawTokenStats {
  /** Selected currency. Market cap, falling back to diluted market cap. */
  marketCap: number | null;
  /** USD. Pool liquidity. Needs `usdToSelectedRate` before it can be shown. */
  liquidityUsd: number | null;
  /** Selected currency. Used only when `liquidityUsd` cannot be converted. */
  fallbackLiquidity: number | null;
  /**
   * Units of the selected currency per US dollar, or null when the market data
   * cannot provide it.
   */
  usdToSelectedRate: number | null;
  /** Selected currency. 24h volume from the price API. */
  volume24h: number | null;
  /** USD. Blockaid's 24h trade volume, used only when `volume24h` is absent. */
  fallbackVolume24hUsd: number | null;
  holders: number | null;
  /** Percent, 0-100. */
  top10Pct: number | null;
  /** Percent. */
  taxBuy: number | null;
  /** Percent. */
  taxSell: number | null;
  /** Selected currency. */
  high1d: number | null;
  /** Selected currency. */
  low1d: number | null;
  circulatingSupply: number | null;
  /** Percent, 0-100. */
  lpLockedPct: number | null;
  /** `marketName · pairName` of the deepest pool. */
  primaryPool: string | null;
  /** How many volume-manipulation flags Blockaid raised. */
  volumeFlagCount: number;
  listedOnExchange: boolean;
  /** ISO timestamp of token creation. */
  created: string | null;
}
