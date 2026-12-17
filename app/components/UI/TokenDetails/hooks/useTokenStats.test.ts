import { renderHook } from '@testing-library/react-native';
import type { TokenSecurityData } from '@metamask/assets-controllers';
import { useTokenStats } from './useTokenStats';
import { TokenStatKey } from '../constants/tokenStats';
import type { TokenMarketData } from '../queries/tokenMarketData';

const buildMarketData = (
  overrides: Partial<TokenMarketData> = {},
): TokenMarketData =>
  ({
    assetPriceType: 'fungible',
    lastUpdated: 0,
    price: 1,
    usdPrice: 1,
    marketCap: 12_400_000,
    totalVolume: 48_300_000,
    high1d: 0.04312,
    low1d: 0.039812,
    circulatingSupply: 12_400_000,
    ...overrides,
  }) as TokenMarketData;

const buildSecurityData = (
  overrides: Partial<TokenSecurityData> = {},
): TokenSecurityData =>
  ({
    resultType: 'Benign',
    maliciousScore: '0',
    features: [],
    fees: { transfer: 0, transferFeeMaxAmount: null, buy: 0, sell: 0 },
    financialStats: {
      supply: 1_000_000,
      topHolders: [
        { label: 'wallet', name: null, address: '0x1', holdingPercentage: 10 },
        { label: 'wallet', name: null, address: '0x2', holdingPercentage: 8.4 },
      ],
      holdersCount: 12_900,
      tradeVolume24h: null,
      lockedLiquidityPct: null,
      markets: [
        {
          marketType: 'uniswap_v2',
          marketName: 'Uniswap',
          pairName: 'X/WETH',
          reserveUSD: 560_000,
        },
      ],
    },
    metadata: {
      externalLinks: {
        homepage: null,
        twitterPage: null,
        telegramChannelId: null,
      },
    },
    // Zoned, as the API sends it. Without the `Z` this parses as local time
    // and the late hour lands on the next UTC day in half the world.
    created: '2026-10-05T21:57:11Z',
    ...overrides,
  }) as TokenSecurityData;

const renderStats = (
  params: Partial<Parameters<typeof useTokenStats>[0]> = {},
) =>
  renderHook(() =>
    useTokenStats({
      marketData: buildMarketData(),
      isMarketDataLoading: false,
      securityData: buildSecurityData(),
      currentCurrency: 'usd',
      ...params,
    }),
  ).result.current;

describe('useTokenStats', () => {
  it('formats every stat from complete data', () => {
    const stats = renderStats();

    expect(stats[TokenStatKey.MarketCap]?.value).toBe('$12.4M');
    expect(stats[TokenStatKey.Liquidity]?.value).toBe('$560.0K');
    expect(stats[TokenStatKey.Volume24h]?.value).toBe('$48.3M');
    expect(stats[TokenStatKey.Holders]?.value).toBe('12.9K');
    expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
    expect(stats[TokenStatKey.Tax]?.value).toBe('0% / 0%');
    expect(stats[TokenStatKey.CirculatingSupply]?.value).toBe('12.4M');
  });

  it('formats the 24h range like the price header', () => {
    const stats = renderStats();

    expect(stats[TokenStatKey.HighLow24h]?.value).toBe('$0.0431 / $0.0398');
  });

  // Liquidity over market cap: 560k / 12.4m = 4.52%.
  it('computes Liq/MC from liquidity and market cap', () => {
    const stats = renderStats();

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBe('4.52%');
  });

  it('flags a thin pool as a warning', () => {
    const stats = renderStats();

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.isWarning).toBe(true);
  });

  it('does not flag a deep pool as a warning', () => {
    const stats = renderStats({
      marketData: buildMarketData({
        marketCap: 10_000_000,
        liquidity: 1_000_000,
      }),
      securityData: buildSecurityData({
        financialStats: {
          ...buildSecurityData().financialStats,
          markets: [],
        },
      }),
    });

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBe('10.00%');
    expect(stats[TokenStatKey.LiquidityToMarketCap]?.isWarning).toBe(false);
  });

  it('omits Liq/MC when market cap is unknown', () => {
    const stats = renderStats({
      marketData: buildMarketData({
        marketCap: undefined,
        dilutedMarketCap: undefined,
      }),
    });

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBeNull();
    expect(stats[TokenStatKey.LiquidityToMarketCap]?.isWarning).toBe(false);
  });

  it('omits Liq/MC when liquidity is unknown', () => {
    const stats = renderStats({
      securityData: buildSecurityData({
        financialStats: {
          ...buildSecurityData().financialStats,
          markets: [],
        },
      }),
      marketData: buildMarketData({ liquidity: undefined }),
    });

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBeNull();
    expect(stats[TokenStatKey.LiquidityToMarketCap]?.isWarning).toBe(false);
  });

  it('converts USD liquidity into the selected currency', () => {
    // price over usdPrice gives 0.5 units of the selected currency per dollar.
    const stats = renderStats({
      marketData: buildMarketData({ price: 0.5, usdPrice: 1 }),
      currentCurrency: 'eur',
    });

    expect(stats[TokenStatKey.Liquidity]?.value).toBe('€280.0K');
  });

  it('converts the USD trade volume fallback into the selected currency', () => {
    const stats = renderStats({
      marketData: buildMarketData({
        price: 0.5,
        usdPrice: 1,
        totalVolume: undefined,
      }),
      securityData: buildSecurityData({
        financialStats: {
          ...buildSecurityData().financialStats,
          tradeVolume24h: 1_000_000,
        },
      }),
      currentCurrency: 'eur',
    });

    expect(stats[TokenStatKey.Volume24h]?.value).toBe('€500.0K');
  });

  it('omits the trade volume fallback when the rate is underivable and the currency is not USD', () => {
    const stats = renderStats({
      marketData: null,
      securityData: buildSecurityData({
        financialStats: {
          ...buildSecurityData().financialStats,
          tradeVolume24h: 1_000_000,
        },
      }),
      currentCurrency: 'eur',
    });

    expect(stats[TokenStatKey.Volume24h]?.value).toBeNull();
  });

  // Showing an unconverted dollar figure under a euro sign would be a wrong
  // reading rather than a missing one, so it is withheld.
  it('omits liquidity when the rate is underivable and the currency is not USD', () => {
    const stats = renderStats({ marketData: null, currentCurrency: 'eur' });

    expect(stats[TokenStatKey.Liquidity]?.value).toBeNull();
  });

  // A dollar is a dollar, so a user already on USD still gets their figure.
  it('shows liquidity unconverted when the rate is underivable but the currency is USD', () => {
    const stats = renderStats({ marketData: null, currentCurrency: 'usd' });

    expect(stats[TokenStatKey.Liquidity]?.value).toBe('$560.0K');
  });

  // Liquidity cannot be labelled before the rate arrives, so it waits with the
  // market-sourced cells rather than rendering a figure it has to correct.
  it('marks liquidity as loading alongside the market-sourced stats', () => {
    const stats = renderStats({
      marketData: null,
      isMarketDataLoading: true,
      currentCurrency: 'eur',
    });

    expect(stats[TokenStatKey.Liquidity]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.Liquidity]?.value).toBeNull();
  });

  it('falls back per stat when market data is absent entirely', () => {
    const stats = renderStats({ marketData: null });

    expect(stats[TokenStatKey.MarketCap]?.value).toBeNull();
    expect(stats[TokenStatKey.Volume24h]?.value).toBeNull();
    expect(stats[TokenStatKey.HighLow24h]?.value).toBeNull();
    expect(stats[TokenStatKey.CirculatingSupply]?.value).toBeNull();
    // Security-sourced stats are unaffected.
    expect(stats[TokenStatKey.Holders]?.value).toBe('12.9K');
    expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
  });

  it('falls back per stat when security data is absent entirely', () => {
    const stats = renderStats({ securityData: null });

    expect(stats[TokenStatKey.Liquidity]?.value).toBeNull();
    expect(stats[TokenStatKey.Holders]?.value).toBeNull();
    expect(stats[TokenStatKey.Top10]?.value).toBeNull();
    expect(stats[TokenStatKey.Tax]?.value).toBeNull();
    // Market-sourced stats are unaffected.
    expect(stats[TokenStatKey.MarketCap]?.value).toBe('$12.4M');
  });

  // An undetermined sell fee is not a zero fee, and showing one side alone
  // would imply the other is free.
  it('omits tax when the sell fee is undetermined', () => {
    const stats = renderStats({
      securityData: buildSecurityData({
        fees: { transfer: 0, transferFeeMaxAmount: null, buy: 5, sell: null },
      }),
    });

    expect(stats[TokenStatKey.Tax]?.value).toBeNull();
  });

  it('keeps a decimal on a fractional fee', () => {
    const stats = renderStats({
      securityData: buildSecurityData({
        fees: { transfer: 0, transferFeeMaxAmount: null, buy: 2.5, sell: 3 },
      }),
    });

    expect(stats[TokenStatKey.Tax]?.value).toBe('2.5% / 3%');
  });

  it('omits the 24h range when only one end is known', () => {
    const stats = renderStats({
      marketData: buildMarketData({ low1d: undefined }),
    });

    expect(stats[TokenStatKey.HighLow24h]?.value).toBeNull();
  });

  it('marks only the stats that need market data as loading', () => {
    const stats = renderStats({
      marketData: null,
      isMarketDataLoading: true,
    });

    expect(stats[TokenStatKey.MarketCap]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.Volume24h]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.HighLow24h]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.CirculatingSupply]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.Holders]?.isLoading).toBeUndefined();
    expect(stats[TokenStatKey.Tax]?.isLoading).toBeUndefined();
  });

  // The five stats only the Security tab shows. They moved here from
  // `securityFacts` so that every figure on either surface comes from one
  // place, even the ones the bar has no cell for.
  describe('the Security tab stats', () => {
    it('names the deepest market as the primary pool', () => {
      const stats = renderStats();

      expect(stats[TokenStatKey.PrimaryPool]?.value).toBe(
        'Uniswap \u00b7 X/WETH',
      );
    });

    // "Primary" is the largest reserve, which is a choice: `markets[]` carries
    // no primary-pool flag.
    it('picks the deepest of several markets', () => {
      const stats = renderStats({
        securityData: buildSecurityData({
          financialStats: {
            ...buildSecurityData().financialStats,
            markets: [
              {
                marketType: 'uniswap_v2',
                marketName: 'Shallow',
                pairName: 'X/WETH',
                reserveUSD: 10_000,
              },
              {
                marketType: 'uniswap_v2',
                marketName: 'Deep',
                pairName: 'X/USDC',
                reserveUSD: 900_000,
              },
            ],
          },
        }),
      });

      expect(stats[TokenStatKey.PrimaryPool]?.value).toBe('Deep \u00b7 X/USDC');
    });

    it('dashes the pool out when no markets came back', () => {
      const stats = renderStats({
        securityData: buildSecurityData({
          financialStats: {
            ...buildSecurityData().financialStats,
            markets: [],
          },
        }),
      });

      expect(stats[TokenStatKey.PrimaryPool]?.value).toBeNull();
    });

    it('keeps zero locked liquidity as a reading rather than a dash', () => {
      const stats = renderStats({
        securityData: buildSecurityData({
          financialStats: {
            ...buildSecurityData().financialStats,
            lockedLiquidityPct: 0,
          },
        }),
      });

      expect(stats[TokenStatKey.LpBurnedLocked]?.value).toBe('0.0%');
    });

    it('dashes LP locked out when the payload omits it', () => {
      const stats = renderStats();

      expect(stats[TokenStatKey.LpBurnedLocked]?.value).toBeNull();
    });

    // These four featureIds are ones Blockaid states explicitly, so "none
    // detected" is a real reading rather than an inference from silence.
    it('says none detected when no volume feature fired', () => {
      const stats = renderStats();

      expect(stats[TokenStatKey.VolumeFlags]?.value).toBe('None detected');
    });

    it('counts the volume flags that fired', () => {
      const stats = renderStats({
        securityData: buildSecurityData({
          features: [
            { featureId: 'WASH_TRADING', type: 'Warning', description: '' },
            { featureId: 'FAKE_VOLUME', type: 'Warning', description: '' },
          ],
        }),
      });

      expect(stats[TokenStatKey.VolumeFlags]?.value).toBe('2 detected');
    });

    it.each([
      [[{ featureId: 'LISTED_ON_CENTRALIZED_EXCHANGE' }], 'Yes'],
      [[], 'No'],
    ])('reports a centralized exchange listing as %#: %s', (features, word) => {
      const stats = renderStats({
        securityData: buildSecurityData({
          features: features.map((f) => ({
            ...f,
            type: 'Benign',
            description: '',
          })),
        }),
      });

      expect(stats[TokenStatKey.ListedOnExchange]?.value).toBe(word);
    });

    // Formatted in UTC: the API sends midnight UTC, so device-local
    // formatting would show the previous day everywhere west of Greenwich.
    it('formats the creation date on the day the API meant', () => {
      const stats = renderStats();

      expect(stats[TokenStatKey.Created]?.value).toBe('Oct 5, 2026');
    });

    it.each([['' as const], ['not-a-date']])(
      'dashes the date out for %p rather than rendering Invalid Date',
      (created) => {
        const stats = renderStats({
          securityData: buildSecurityData({ created }),
        });

        expect(stats[TokenStatKey.Created]?.value).toBeNull();
      },
    );
  });

  it('fills gaps from diluted market cap, price liquidity, and trade volume', () => {
    const stats = renderStats({
      marketData: buildMarketData({
        marketCap: undefined,
        totalVolume: undefined,
        dilutedMarketCap: 23_975,
        liquidity: 9_181.67,
      }),
      securityData: buildSecurityData({
        financialStats: {
          ...buildSecurityData().financialStats,
          markets: [],
          tradeVolume24h: 8_355.5,
        },
      }),
    });

    expect(stats[TokenStatKey.MarketCap]?.value).toBe('$24.0K');
    expect(stats[TokenStatKey.Liquidity]?.value).toBe('$9.2K');
    expect(stats[TokenStatKey.Volume24h]?.value).toBe('$8.4K');
    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBe('38.30%');
  });

  // Top 10 is the Blockaid wallet-only sum (10 + 8.4), with no launchpad
  // override ahead of it.
  it('reads top 10 from the Blockaid wallet holders', () => {
    const stats = renderStats();

    expect(stats[TokenStatKey.Holders]?.value).toBe('12.9K');
    expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
  });

  it('reads the holder count from the token API ahead of Blockaid', () => {
    const stats = renderStats({
      tokenApiHoldersCount: 1_250,
    });

    expect(stats[TokenStatKey.Holders]?.value).toBe('1.3K');
    expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
  });

  it('falls back to Blockaid holders when the token API count is missing', () => {
    const stats = renderStats({
      tokenApiHoldersCount: null,
    });

    expect(stats[TokenStatKey.Holders]?.value).toBe('12.9K');
  });

  describe('launchpad live stats', () => {
    it('prefers live liquidity over Blockaid liquidity', () => {
      const stats = renderStats({
        launchpadLiveStats: { liquidityUsd: 3_815, holderCount: null },
      });

      expect(stats[TokenStatKey.Liquidity]?.value).toBe('$3.8K');
    });

    // Live liquidity is USD, like Blockaid's: price 0.9 / usdPrice 1 = 0.9 EUR per USD.
    it('converts live liquidity into the selected currency', () => {
      const stats = renderStats({
        marketData: buildMarketData({ price: 0.9, usdPrice: 1 }),
        currentCurrency: 'eur',
        launchpadLiveStats: { liquidityUsd: 10_000, holderCount: null },
      });

      expect(stats[TokenStatKey.Liquidity]?.value).toBe('€9.0K');
    });

    // 3,815 / 12.4m = 0.03%.
    it('derives Liq/MC from live liquidity', () => {
      const stats = renderStats({
        launchpadLiveStats: { liquidityUsd: 3_815, holderCount: null },
      });

      expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBe('0.03%');
    });

    it('prefers live holders over the token API count', () => {
      const stats = renderStats({
        tokenApiHoldersCount: 1_250,
        launchpadLiveStats: { liquidityUsd: null, holderCount: 69 },
      });

      expect(stats[TokenStatKey.Holders]?.value).toBe('69');
    });

    it('falls back to fetched values for fields the live stats lack', () => {
      const stats = renderStats({
        tokenApiHoldersCount: 1_250,
        launchpadLiveStats: { liquidityUsd: null, holderCount: null },
      });

      expect(stats[TokenStatKey.Liquidity]?.value).toBe('$560.0K');
      expect(stats[TokenStatKey.Holders]?.value).toBe('1.3K');
    });

    it('leaves Top 10 on Blockaid', () => {
      const stats = renderStats({
        launchpadLiveStats: { liquidityUsd: 3_815, holderCount: 69 },
      });

      expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
    });

    it('matches the fetched-only output when live stats are null', () => {
      expect(renderStats({ launchpadLiveStats: null })).toEqual(renderStats());
    });
  });
});
