import { strings } from '../../../../../../locales/i18n';
import { TokenStatKey } from '../../constants/tokenStats';
import { formatTokenStats } from './formatTokenStats';
import type { RawTokenStats } from './types';

const buildRaw = (overrides: Partial<RawTokenStats> = {}): RawTokenStats => ({
  marketCap: 12_400_000,
  liquidityUsd: 560_000,
  fallbackLiquidity: null,
  usdToSelectedRate: 1,
  volume24h: 48_300_000,
  fallbackVolume24hUsd: null,
  holders: 12_900,
  top10Pct: 18.4,
  taxBuy: 1,
  taxSell: 2,
  high1d: 2.5,
  low1d: 1.1,
  circulatingSupply: 420_000_000,
  lpLockedPct: 40,
  primaryPool: 'Uniswap \u00b7 X/WETH',
  volumeFlagCount: 0,
  listedOnExchange: true,
  created: '2026-10-05T21:57:11Z',
  ...overrides,
});

const usd = { currentCurrency: 'usd', isMarketDataLoading: false };

describe('formatTokenStats', () => {
  it('formats each reading for display', () => {
    const stats = formatTokenStats(buildRaw(), usd);

    expect(stats[TokenStatKey.MarketCap]?.value).toBe('$12.4M');
    expect(stats[TokenStatKey.Liquidity]?.value).toBe('$560.0K');
    expect(stats[TokenStatKey.Holders]?.value).toBe('12.9K');
    expect(stats[TokenStatKey.Top10]?.value).toBe('18.4%');
    expect(stats[TokenStatKey.Tax]?.value).toBe('1% / 2%');
    expect(stats[TokenStatKey.LpBurnedLocked]?.value).toBe('40.0%');
    expect(stats[TokenStatKey.PrimaryPool]?.value).toBe(
      'Uniswap \u00b7 X/WETH',
    );
    expect(stats[TokenStatKey.Created]?.value).toBe('Oct 5, 2026');
  });

  it('converts USD liquidity with the derived rate', () => {
    const stats = formatTokenStats(buildRaw({ usdToSelectedRate: 0.9 }), {
      currentCurrency: 'eur',
      isMarketDataLoading: false,
    });

    expect(stats[TokenStatKey.Liquidity]?.value).toBe('€504.0K');
  });

  it('falls back to price-API liquidity when a non-USD rate is missing', () => {
    const stats = formatTokenStats(
      buildRaw({ usdToSelectedRate: null, fallbackLiquidity: 450_000 }),
      { currentCurrency: 'eur', isMarketDataLoading: false },
    );

    expect(stats[TokenStatKey.Liquidity]?.value).toBe('€450.0K');
  });

  it('treats USD as a rate of 1 when the rate is missing', () => {
    const stats = formatTokenStats(buildRaw({ usdToSelectedRate: null }), usd);

    expect(stats[TokenStatKey.Liquidity]?.value).toBe('$560.0K');
  });

  it('prefers price-API volume over the USD trade volume fallback', () => {
    const stats = formatTokenStats(
      buildRaw({ usdToSelectedRate: 0.5, fallbackVolume24hUsd: 1_000_000 }),
      { currentCurrency: 'eur', isMarketDataLoading: false },
    );

    expect(stats[TokenStatKey.Volume24h]?.value).toBe('€48.3M');
  });

  it('converts the USD trade volume fallback with the derived rate', () => {
    const stats = formatTokenStats(
      buildRaw({
        volume24h: null,
        fallbackVolume24hUsd: 1_000_000,
        usdToSelectedRate: 0.5,
      }),
      { currentCurrency: 'eur', isMarketDataLoading: false },
    );

    expect(stats[TokenStatKey.Volume24h]?.value).toBe('€500.0K');
  });

  it('omits the trade volume fallback when a non-USD rate is missing', () => {
    const stats = formatTokenStats(
      buildRaw({
        volume24h: null,
        fallbackVolume24hUsd: 1_000_000,
        usdToSelectedRate: null,
      }),
      { currentCurrency: 'eur', isMarketDataLoading: false },
    );

    expect(stats[TokenStatKey.Volume24h]?.value).toBeNull();
  });

  it('shows the trade volume fallback unconverted for USD users', () => {
    const stats = formatTokenStats(
      buildRaw({
        volume24h: null,
        fallbackVolume24hUsd: 1_000_000,
        usdToSelectedRate: null,
      }),
      usd,
    );

    expect(stats[TokenStatKey.Volume24h]?.value).toBe('$1.0M');
  });

  // 560k / 12.4m = 4.52%, under the low-liquidity threshold.
  it('derives Liq/MC from the winning liquidity and flags a thin pool', () => {
    const stats = formatTokenStats(buildRaw(), usd);

    expect(stats[TokenStatKey.LiquidityToMarketCap]?.value).toBe('4.52%');
    expect(stats[TokenStatKey.LiquidityToMarketCap]?.isWarning).toBe(true);
  });

  it('words the volume flag count', () => {
    expect(
      formatTokenStats(buildRaw({ volumeFlagCount: 0 }), usd)[
        TokenStatKey.VolumeFlags
      ]?.value,
    ).toBe(strings('token_details_v1.security_tab.values.none_detected'));
    expect(
      formatTokenStats(buildRaw({ volumeFlagCount: 2 }), usd)[
        TokenStatKey.VolumeFlags
      ]?.value,
    ).toBe(
      strings('token_details_v1.security_tab.values.detected', { count: 2 }),
    );
  });

  it('marks the market-scheduled cells as loading', () => {
    const stats = formatTokenStats(buildRaw(), {
      currentCurrency: 'usd',
      isMarketDataLoading: true,
    });

    expect(stats[TokenStatKey.MarketCap]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.Liquidity]?.isLoading).toBe(true);
    expect(stats[TokenStatKey.Holders]?.isLoading).toBeUndefined();
  });

  it('renders absent readings as null', () => {
    const stats = formatTokenStats(
      buildRaw({ holders: null, top10Pct: null, created: null }),
      usd,
    );

    expect(stats[TokenStatKey.Holders]?.value).toBeNull();
    expect(stats[TokenStatKey.Top10]?.value).toBeNull();
    expect(stats[TokenStatKey.Created]?.value).toBeNull();
  });
});
