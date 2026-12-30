import type { ImageOrSvgSrc } from '@metamask/design-system-react-native';
import type { ImageSourcePropType } from 'react-native';
import {
  CaipChainId,
  isCaipChainId,
  KnownCaipNamespace,
  parseCaipChainId,
} from '@metamask/utils';
import {
  getDefaultNetworkByChainId,
  getTestNetImageByChainId,
  isTestNet,
} from '../../../../../util/networks';
import {
  CustomNetworkImgMapping,
  PopularList,
  UnpopularNetworkList,
  getNonEvmNetworkImageSourceByChainId,
} from '../../../../../util/networks/customNetworks';
import { caipChainIdToHex } from '../../../Rewards/utils/formatUtils';
import { TimeOption } from '../TrendingTokensBottomSheet/TrendingTokenTimeBottomSheet';
import { NumberFormatPresets } from '@metamask/client-utils';
import { getFormatters } from '../../../../hooks/useFormatters';

export const getCaipChainIdFromAssetId = (assetId: string): CaipChainId =>
  assetId.split('/')[0] as CaipChainId;

export { caipChainIdToHex };

export const getNetworkBadgeSource = (
  caipChainId: CaipChainId,
): ImageSourcePropType | undefined => {
  const hexChainId = caipChainIdToHex(caipChainId);
  if (isTestNet(hexChainId)) return getTestNetImageByChainId(hexChainId);
  const defaultNetwork = getDefaultNetworkByChainId(hexChainId) as
    | { imageSource: ImageSourcePropType }
    | undefined;
  if (defaultNetwork) return defaultNetwork.imageSource;
  const unpopularNetwork = UnpopularNetworkList.find(
    (n) => n.chainId === hexChainId,
  );
  const popularNetwork = PopularList.find((n) => n.chainId === hexChainId);
  const network = unpopularNetwork || popularNetwork;
  if (network) return network.rpcPrefs.imageSource;
  if (
    isCaipChainId(caipChainId) &&
    parseCaipChainId(caipChainId).namespace !== KnownCaipNamespace.Eip155
  ) {
    return getNonEvmNetworkImageSourceByChainId(caipChainId);
  }
  const customNetworkImg = CustomNetworkImgMapping[hexChainId];
  if (customNetworkImg) return customNetworkImg as ImageSourcePropType;
  return undefined;
};

/** Same lookup as `getNetworkBadgeSource`, typed for design-system `BadgeNetwork`. */
export const getNetworkBadgeSrc = (
  caipChainId: CaipChainId,
): ImageOrSvgSrc | undefined =>
  getNetworkBadgeSource(caipChainId) as ImageOrSvgSrc | undefined;

/** One decimal keeps "cap • vol" subtitles short enough to fit beside the price. */
const ROW_COMPACT_OPTIONS: Intl.NumberFormatOptions = {
  ...NumberFormatPresets.compact,
  maximumFractionDigits: 1,
};

/**
 * Formats an amount in the app language, compact from 1,000 up.
 * @param value - The number to format
 * @param currencyCode - ISO 4217 currency code (e.g. 'USD', 'EUR'). Defaults to 'USD'.
 * @param compactOptions - Options for amounts from 1,000 up. Defaults to up to 2 decimals.
 * @returns Formatted string (e.g., "$13.45B", "€34.2M", "$532.50", or "1,5 Mrd. €" in German)
 */
export function formatCompactCurrency(
  value: number,
  currencyCode: string = 'USD',
  compactOptions: Intl.NumberFormatOptions = NumberFormatPresets.compact,
): string {
  const num = Number(value);
  if (isNaN(num)) return 'Invalid number';

  const currency = currencyCode.toUpperCase();
  const { formatCurrency } = getFormatters();
  return Math.abs(num) < 1_000
    ? formatCurrency(num, currency)
    : formatCurrency(num, currency, compactOptions);
}

/**
 * Formats market cap as a label.
 *
 * @param marketCap - Market capitalization value
 * @param currencyCode - ISO 4217 currency code (e.g. 'USD', 'EUR'). Defaults to 'USD'.
 * @returns Formatted string (e.g., "$13B cap" or "- cap" for zero)
 */
export function formatMarketCap(
  marketCap: number,
  currencyCode: string = 'USD',
): string {
  const capStr =
    marketCap === 0
      ? '-'
      : formatCompactCurrency(marketCap, currencyCode, ROW_COMPACT_OPTIONS);
  return `${capStr} cap`;
}

/**
 * Formats market cap and volume as a combined string
 * Shows dash for zero values
 * @param marketCap - Market capitalization, shown as is. Only the Trending API converts it to `currencyCode`; search, RWA and watchlist caps are USD.
 * @param usdVolume - Trading volume in USD, as the API returns it
 * @param currencyCode - ISO 4217 currency code (e.g. 'USD', 'EUR'). Defaults to 'USD'.
 * @param usdToCurrencyRate - Units of `currencyCode` per US dollar. Without it the volume stays in USD and is labelled as USD.
 * @returns Formatted string (e.g., "$13B cap • $34.2M vol" or "- cap • - vol" for zeros)
 */
export function formatMarketStats(
  marketCap: number,
  usdVolume: number,
  currencyCode: string = 'USD',
  usdToCurrencyRate?: number,
): string {
  const volStr =
    usdVolume === 0
      ? '-'
      : formatUsdInCurrency(usdVolume, currencyCode, usdToCurrencyRate);
  return `${formatMarketCap(marketCap, currencyCode)} • ${volStr} vol`;
}

/**
 * Compact amount for a USD value: converted to `currencyCode` when the rate is
 * known, otherwise shown in USD so it is never labelled with the wrong currency.
 */
export function formatUsdInCurrency(
  usdValue: number,
  currencyCode: string,
  usdToCurrencyRate: number | undefined,
): string {
  return usdToCurrencyRate
    ? formatCompactCurrency(
        usdValue * usdToCurrencyRate,
        currencyCode,
        ROW_COMPACT_OPTIONS,
      )
    : // Intended: a row reads `€13B cap • $22M vol` until currency rates load.
      formatCompactCurrency(usdValue, 'USD', ROW_COMPACT_OPTIONS);
}

/**
 * Formats the search-row subtitle: token symbol and market cap.
 *
 * @param symbol - Token symbol
 * @param marketCap - Market capitalization value
 * @param currencyCode - ISO 4217 currency code (e.g. 'USD', 'EUR'). Defaults to 'USD'.
 * @returns Formatted string (e.g., "USDC · $75.6B cap")
 */
export function formatSearchStats(
  symbol: string | undefined,
  marketCap: number,
  currencyCode: string = 'USD',
): string {
  return [symbol, formatMarketCap(marketCap, currencyCode)]
    .filter(Boolean)
    .join(' \u00B7 ');
}

/**
 * Maps TimeOption to the corresponding priceChangePct field key
 */
export const getPriceChangeFieldKey = (
  timeOption: TimeOption,
): 'h24' | 'h6' | 'h1' | 'm5' => {
  switch (timeOption) {
    case TimeOption.TwentyFourHours:
      return 'h24';
    case TimeOption.SixHours:
      return 'h6';
    case TimeOption.OneHour:
      return 'h1';
    case TimeOption.FiveMinutes:
      return 'm5';
    default:
      return 'h24';
  }
};
