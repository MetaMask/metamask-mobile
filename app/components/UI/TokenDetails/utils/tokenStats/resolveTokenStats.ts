import type {
  TokenSecurityData,
  TokenSecurityFinancialStats,
  TokenSecurityMarket,
} from '@metamask/assets-controllers';
import { sumTopTenPercentage } from '../securityFacts';
import type { RawTokenStats, TokenStatsMarketData } from './types';

/** Volume manipulation Blockaid names explicitly. */
const VOLUME_FLAG_FEATURE_IDS = [
  'INORGANIC_VOLUME',
  'WASH_TRADING',
  'FAKE_VOLUME',
  'FAKE_TRADE_MAKER_COUNT',
];

const LISTED_ON_EXCHANGE_FEATURE_ID = 'LISTED_ON_CENTRALIZED_EXCHANGE';

export interface ResolveTokenStatsParams {
  marketData: TokenStatsMarketData;
  securityData?: TokenSecurityData | null;
  /** `holders.count` from the token API. Blockaid is the fallback. */
  tokenApiHoldersCount?: number | null;
}

/**
 * Total value locked across the token's pools, in USD.
 *
 * `reserveUSD` counts both sides of each pool, which is the convention the
 * Liq/MC bands in `liquidityToMarketCap` are stated in.
 */
const getLiquidityUsd = (
  financialStats: TokenSecurityFinancialStats | null | undefined,
): number | null => {
  const markets = financialStats?.markets;
  if (!markets?.length) {
    return null;
  }

  return markets.reduce((total, market) => total + (market.reserveUSD ?? 0), 0);
};

/**
 * Units of the selected currency per US dollar, derived from the two prices
 * the API returns for the same token.
 *
 * The security data reports liquidity in USD while everything from the price
 * API follows the user's selected currency, so the two cannot sit side by side
 * untouched. Rather than pulling in a currency-rate selector, this reads the
 * rate out of `price` over `usdPrice`, which describes the same asset at the
 * same moment. Returns null when the rate cannot be derived, so the caller
 * decides whether to show an unconverted figure or nothing.
 */
const getUsdToSelectedCurrencyRate = (
  marketData: TokenStatsMarketData,
): number | null => {
  const { price, usdPrice } = marketData ?? {};

  if (
    price == null ||
    usdPrice == null ||
    !Number.isFinite(price) ||
    !Number.isFinite(usdPrice) ||
    usdPrice <= 0
  ) {
    return null;
  }

  return price / usdPrice;
};

/**
 * The deepest pool, named as `marketName · pairName`.
 *
 * `markets[]` carries no primary-pool flag, so "primary" is defined here as
 * the largest reserve. That is a choice rather than a reading.
 */
const resolvePrimaryPool = (
  markets: readonly TokenSecurityMarket[],
): string | null => {
  const deepest = markets.reduce<TokenSecurityMarket | null>(
    (best, market) =>
      best === null || (market.reserveUSD ?? 0) > (best.reserveUSD ?? 0)
        ? market
        : best,
    null,
  );
  return deepest?.marketName && deepest?.pairName
    ? `${deepest.marketName} \u00b7 ${deepest.pairName}`
    : null;
};

/**
 * Reads every stat out of the fetched sources, applying each one's priority.
 *
 * The only place that knows the market and security payload shapes. Market
 * cap, 24h volume, the 24h range and circulating supply come from the price
 * API. Top 10, tax, LP locked, pools, volume flags, exchange listing and the
 * creation date come from Blockaid. Holders prefers the token API count, then
 * Blockaid's.
 *
 * @param params - The fetched sources.
 * @returns Unformatted readings, `null` where a source had nothing.
 */
export const resolveTokenStats = ({
  marketData,
  securityData,
  tokenApiHoldersCount,
}: ResolveTokenStatsParams): RawTokenStats => {
  const financialStats = securityData?.financialStats;
  const features = securityData?.features ?? [];
  const markets = financialStats?.markets ?? [];

  return {
    marketCap: marketData?.marketCap ?? marketData?.dilutedMarketCap ?? null,
    liquidityUsd: getLiquidityUsd(financialStats),
    fallbackLiquidity: marketData?.liquidity ?? null,
    usdToSelectedRate: getUsdToSelectedCurrencyRate(marketData),
    volume24h: marketData?.totalVolume ?? null,
    fallbackVolume24hUsd: financialStats?.tradeVolume24h ?? null,
    holders: tokenApiHoldersCount ?? financialStats?.holdersCount ?? null,
    top10Pct: sumTopTenPercentage(financialStats),
    taxBuy: securityData?.fees?.buy ?? null,
    taxSell: securityData?.fees?.sell ?? null,
    high1d: marketData?.high1d ?? null,
    low1d: marketData?.low1d ?? null,
    circulatingSupply: marketData?.circulatingSupply ?? null,
    lpLockedPct: financialStats?.lockedLiquidityPct ?? null,
    primaryPool: resolvePrimaryPool(markets),
    volumeFlagCount: features.filter((feature) =>
      VOLUME_FLAG_FEATURE_IDS.includes(feature.featureId),
    ).length,
    listedOnExchange: features.some(
      (feature) => feature.featureId === LISTED_ON_EXCHANGE_FEATURE_ID,
    ),
    created: securityData?.created ?? null,
  };
};
