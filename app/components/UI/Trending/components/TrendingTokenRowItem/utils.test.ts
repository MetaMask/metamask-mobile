import I18n from '../../../../../../locales/i18n';
import type { CaipChainId } from '@metamask/utils';
import {
  caipChainIdToHex,
  formatCompactCurrency,
  formatMarketStats,
  formatSearchStats,
  formatUsdInCurrency,
  getCaipChainIdFromAssetId,
  getNetworkBadgeSource,
  getNetworkBadgeSrc,
  getPriceChangeFieldKey,
} from './utils';
import { TimeOption } from '../TrendingTokensBottomSheet/TrendingTokenTimeBottomSheet';

describe('formatCompactCurrency', () => {
  it.each([
    [13_000_000_000, '$13B'],
    [2_500_000_000, '$2.5B'],
    [75_641_301_011.76, '$75.64B'],
    [999_999_999_999, '$1T'],
    [34_200_000, '$34.2M'],
    [974_248_822.2, '$974.25M'],
    [999_999_999, '$1B'],
    [850_500, '$850.5K'],
    [123_456, '$123.46K'],
    [999_999, '$1M'],
    [1_000, '$1K'],
    [1_000_000, '$1M'],
  ])('formats %d as %s, with up to two decimals', (value, expected) => {
    expect(formatCompactCurrency(value)).toBe(expected);
  });

  it.each([
    [532.5, '$532.50'],
    [123.45, '$123.45'],
    [999.99, '$999.99'],
    [0.01, '$0.01'],
    [0, '$0.00'],
  ])('formats %d below 1,000 as a full amount (%s)', (value, expected) => {
    expect(formatCompactCurrency(value)).toBe(expected);
  });

  it('returns Invalid number for NaN', () => {
    expect(formatCompactCurrency(NaN)).toBe('Invalid number');
  });

  it.each([
    ['EUR', 13_000_000_000, '€13B'],
    ['eur', 1_500_000, '€1.5M'],
    ['JPY', 50_000_000, '¥50M'],
    ['GBP', 5_000_000, '£5M'],
  ])('formats in %s', (currency, value, expected) => {
    expect(formatCompactCurrency(value, currency)).toBe(expected);
  });

  describe('in another app language', () => {
    const originalLocale = I18n.locale;

    afterEach(() => {
      I18n.locale = originalLocale;
    });

    it('uses its separators, suffixes and sign position', () => {
      I18n.locale = 'de';

      expect(formatCompactCurrency(13_450_000_000, 'EUR')).toBe('13,45 Mrd. €');
      expect(formatCompactCurrency(532.5, 'EUR')).toBe('532,50 €');
    });
  });
});

describe('formatMarketStats', () => {
  it('formats market cap and volume', () => {
    expect(formatMarketStats(75_641_301_011.76, 974_248_822.2)).toBe(
      '$75.6B cap • $974.2M vol',
    );
    expect(formatMarketStats(5_000, 123.45)).toBe('$5K cap • $123.45 vol');
  });

  it('rounds row amounts to one decimal so the subtitle fits', () => {
    expect(formatMarketStats(48_150_000, 32_230_000)).toBe(
      '$48.2M cap • $32.2M vol',
    );
    expect(formatMarketStats(2_290_000_000, 22_000_000)).toBe(
      '$2.3B cap • $22M vol',
    );
  });

  it('formats zero values as dashes', () => {
    expect(formatMarketStats(0, 0)).toBe('- cap • - vol');
    expect(formatMarketStats(0, 1_000_000)).toBe('- cap • $1M vol');
    expect(formatMarketStats(1_000_000, 0)).toBe('$1M cap • - vol');
  });

  it('handles NaN values', () => {
    expect(formatMarketStats(NaN, NaN)).toBe(
      'Invalid number cap • Invalid number vol',
    );
  });

  it('converts the USD volume to the selected currency', () => {
    expect(formatMarketStats(13_000_000_000, 22_000_000, 'EUR', 0.92)).toBe(
      '€13B cap • €20.2M vol',
    );
  });

  it('keeps the volume in USD when the rate is unknown', () => {
    expect(formatMarketStats(13_000_000_000, 22_000_000, 'EUR')).toBe(
      '€13B cap • $22M vol',
    );
  });

  it('accepts a lowercase currency code', () => {
    expect(formatMarketStats(1_000_000, 500_000, 'eur', 1)).toBe(
      '€1M cap • €500K vol',
    );
  });
});

describe('formatUsdInCurrency', () => {
  it('converts with the rate', () => {
    expect(formatUsdInCurrency(1_000_000, 'EUR', 0.5)).toBe('€500K');
  });

  it('formats in USD without a rate', () => {
    expect(formatUsdInCurrency(1_000_000, 'EUR', undefined)).toBe('$1M');
  });
});

describe('formatSearchStats', () => {
  it('formats the symbol and market cap', () => {
    expect(formatSearchStats('USDC', 75641301011.76)).toBe('USDC · $75.6B cap');
  });

  it('omits the symbol when it is missing', () => {
    expect(formatSearchStats(undefined, 75641301011.76)).toBe('$75.6B cap');
  });

  it('formats a zero market cap as a dash', () => {
    const result = formatSearchStats('USDC', 0);

    expect(result).toBe('USDC · - cap');
  });

  it('formats the market cap in the given currency', () => {
    const result = formatSearchStats('USDC', 13000000000, 'EUR');

    expect(result).toBe('USDC · €13B cap');
  });

  it('omits an empty symbol', () => {
    const result = formatSearchStats('', 75641301011.76);

    expect(result).toBe('$75.6B cap');
  });
});

describe('getCaipChainIdFromAssetId', () => {
  it('extracts the chain prefix from a CAIP-19 asset id', () => {
    expect(getCaipChainIdFromAssetId('eip155:1/erc20:0xabc')).toBe('eip155:1');
  });

  it('returns the input untouched when there is no slash separator', () => {
    expect(getCaipChainIdFromAssetId('eip155:1')).toBe('eip155:1');
  });
});

describe('caipChainIdToHex', () => {
  it('converts an eip155 reference to a hex chain id', () => {
    expect(caipChainIdToHex('eip155:1' as CaipChainId)).toBe('0x1');
    expect(caipChainIdToHex('eip155:137' as CaipChainId)).toBe('0x89');
  });

  it('passes non-eip155 CAIP ids through unchanged', () => {
    expect(
      caipChainIdToHex(
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as CaipChainId,
      ),
    ).toBe('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp');
  });
});

describe('getNetworkBadgeSource', () => {
  it('returns an image source for a known popular EVM network (mainnet)', () => {
    const src = getNetworkBadgeSource('eip155:1' as CaipChainId);
    expect(src).toBeDefined();
  });

  it('returns undefined for an unknown EVM chain', () => {
    const src = getNetworkBadgeSource('eip155:99999999' as CaipChainId);
    expect(src).toBeUndefined();
  });

  it('returns CustomNetworkImgMapping image for EVM chain not in default/popular lists', () => {
    // Flare mainnet (14) — in CustomNetworkImgMapping as 0xe, not covered by earlier lookups.
    const src = getNetworkBadgeSource('eip155:14' as CaipChainId);
    expect(src).toBeDefined();
  });

  it('does not throw for a non-EVM CAIP chain id', () => {
    // Whether the badge resolves to a real image depends on customNetworks data;
    // we just assert the lookup pipeline handles the non-eip155 branch cleanly.
    expect(() =>
      getNetworkBadgeSource('solana:mainnet' as CaipChainId),
    ).not.toThrow();
  });
});

describe('getNetworkBadgeSrc', () => {
  it('returns the same image source as getNetworkBadgeSource', () => {
    const chainId = 'eip155:1' as CaipChainId;

    expect(getNetworkBadgeSrc(chainId)).toBe(getNetworkBadgeSource(chainId));
  });
});

describe('getPriceChangeFieldKey', () => {
  it('maps each TimeOption to its priceChangePct field key', () => {
    expect(getPriceChangeFieldKey(TimeOption.TwentyFourHours)).toBe('h24');
    expect(getPriceChangeFieldKey(TimeOption.SixHours)).toBe('h6');
    expect(getPriceChangeFieldKey(TimeOption.OneHour)).toBe('h1');
    expect(getPriceChangeFieldKey(TimeOption.FiveMinutes)).toBe('m5');
  });

  it('defaults to h24 for an unknown TimeOption', () => {
    expect(getPriceChangeFieldKey('unknown' as unknown as TimeOption)).toBe(
      'h24',
    );
  });
});
