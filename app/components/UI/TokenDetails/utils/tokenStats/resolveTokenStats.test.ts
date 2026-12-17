import type { TokenSecurityData } from '@metamask/assets-controllers';
import { resolveTokenStats } from './resolveTokenStats';
import type { TokenStatsMarketData } from './types';

const marketData: NonNullable<TokenStatsMarketData> = {
  marketCap: 12_400_000,
  dilutedMarketCap: 20_000_000,
  liquidity: 900_000,
  totalVolume: 48_300_000,
  high1d: 0.04,
  low1d: 0.03,
  circulatingSupply: 12_400_000,
  price: 0.9,
  usdPrice: 1,
};

const securityData = {
  features: [
    { featureId: 'WASH_TRADING' },
    { featureId: 'FAKE_VOLUME' },
    { featureId: 'LISTED_ON_CENTRALIZED_EXCHANGE' },
  ],
  fees: { buy: 1, sell: 2 },
  financialStats: {
    topHolders: [
      { label: 'wallet', address: '0x1', holdingPercentage: 10 },
      { label: 'wallet', address: '0x2', holdingPercentage: 8.4 },
    ],
    holdersCount: 12_900,
    tradeVolume24h: 5_000,
    lockedLiquidityPct: 40,
    markets: [
      { marketName: 'Uniswap', pairName: 'X/WETH', reserveUSD: 400_000 },
      { marketName: 'Raydium', pairName: 'X/SOL', reserveUSD: 160_000 },
    ],
  },
  created: '2026-10-05T21:57:11Z',
} as unknown as TokenSecurityData;

describe('resolveTokenStats', () => {
  it('reads every field from complete sources', () => {
    expect(resolveTokenStats({ marketData, securityData })).toEqual({
      marketCap: 12_400_000,
      liquidityUsd: 560_000,
      fallbackLiquidity: 900_000,
      usdToSelectedRate: 0.9,
      volume24h: 48_300_000,
      fallbackVolume24hUsd: 5_000,
      holders: 12_900,
      top10Pct: 18.4,
      taxBuy: 1,
      taxSell: 2,
      high1d: 0.04,
      low1d: 0.03,
      circulatingSupply: 12_400_000,
      lpLockedPct: 40,
      primaryPool: 'Uniswap \u00b7 X/WETH',
      volumeFlagCount: 2,
      listedOnExchange: true,
      created: '2026-10-05T21:57:11Z',
    });
  });

  it('prefers the token API holder count over Blockaid', () => {
    const raw = resolveTokenStats({
      marketData,
      securityData,
      tokenApiHoldersCount: 1_250,
    });

    expect(raw.holders).toBe(1_250);
  });

  it('falls back to diluted market cap and keeps Blockaid volume apart as USD', () => {
    const raw = resolveTokenStats({
      marketData: {
        ...marketData,
        marketCap: undefined,
        totalVolume: undefined,
      },
      securityData,
    });

    expect(raw.marketCap).toBe(20_000_000);
    expect(raw.volume24h).toBeNull();
    expect(raw.fallbackVolume24hUsd).toBe(5_000);
  });

  it('cannot derive a USD rate without a positive usdPrice', () => {
    const raw = resolveTokenStats({
      marketData: { ...marketData, usdPrice: 0 },
      securityData,
    });

    expect(raw.usdToSelectedRate).toBeNull();
  });

  it('returns nulls and empty defaults with no sources', () => {
    expect(resolveTokenStats({ marketData: null, securityData: null })).toEqual(
      {
        marketCap: null,
        liquidityUsd: null,
        fallbackLiquidity: null,
        usdToSelectedRate: null,
        volume24h: null,
        fallbackVolume24hUsd: null,
        holders: null,
        top10Pct: null,
        taxBuy: null,
        taxSell: null,
        high1d: null,
        low1d: null,
        circulatingSupply: null,
        lpLockedPct: null,
        primaryPool: null,
        volumeFlagCount: 0,
        listedOnExchange: false,
        created: null,
      },
    );
  });
});
