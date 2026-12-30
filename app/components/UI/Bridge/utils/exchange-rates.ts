import {
  formatChainIdToCaip,
  formatChainIdToHex,
  isNonEvmChainId,
  isNativeAddress,
} from '@metamask/bridge-controller';
import { CaipAssetType, CaipChainId, isCaipChainId } from '@metamask/utils';
import { Hex, isStrictHexString } from '@metamask/byte-utils';
import { selectMultichainAssetsRates } from '../../../../selectors/multichain';
import { balanceToFiatNumber } from '../../../../util/number';
import { BridgeToken } from '../types';
import { handleFetch, toChecksumHexAddress } from '@metamask/controller-utils';
import {
  CodefiTokenPricesServiceV2,
  ContractMarketData,
  fetchTokenContractExchangeRates,
  type MarketDataDetails,
} from '@metamask/assets-controllers';
import { safeToChecksumAddress } from '../../../../util/address';
import { toAssetId } from '../hooks/useAssetMetadata/utils';
import { formatCurrency } from './currencyUtils';
import { getFormatters } from '../../../hooks/useFormatters';

/**
 * Converts a fiat value from the user's current currency to USD.
 * Uses the ratio of usdConversionRate / conversionRate for the chain's native
 * currency, since both rates share the same native token denominator
 * (e.g. USD/ETH ÷ EUR/ETH = USD/EUR).
 *
 * @param fiatValue - The value in the user's current fiat currency
 * @param conversionRate - Native token to user's fiat currency rate (e.g. 1 ETH = 2300 EUR)
 * @param usdConversionRate - Native token to USD rate (e.g. 1 ETH = 2500 USD)
 * @returns The value in USD, or 0 if rates are unavailable
 */
export const convertFiatToUsd = (
  fiatValue: number,
  conversionRate: number | null | undefined,
  usdConversionRate: number | null | undefined,
): number | undefined => {
  if (!conversionRate || !usdConversionRate) {
    return undefined;
  }
  return fiatValue * (usdConversionRate / conversionRate);
};

/**
 * Calculates the USD value of a token amount by converting from the user's
 * fiat currency to USD.
 *
 * Looks up the native currency for the given chain to find conversionRate and
 * usdConversionRate. For non-EVM chains (where the native currency won't exist
 * in evmMultiChainCurrencyRates), falls back to any available EVM entry since
 * the ratio usdConversionRate/conversionRate is a pure fiat-to-USD rate,
 * independent of which native token it's derived from.
 *
 * @param tokenFiatValue - The token's value in the user's current fiat currency
 * @param chainId - The chain ID of the source token
 * @param networkConfigurationsByChainId - Network configurations keyed by chain ID (includes both EVM and non-EVM chains)
 * @param evmMultiChainCurrencyRates - Currency rates keyed by native currency ticker
 * @returns The value in USD, or undefined if rates are unavailable
 */
export const calcUsdAmountFromFiat = ({
  tokenFiatValue,
  chainId,
  networkConfigurationsByChainId,
  evmMultiChainCurrencyRates,
}: {
  tokenFiatValue: number;
  chainId: string | undefined;
  networkConfigurationsByChainId: Record<string, { nativeCurrency: string }>;
  evmMultiChainCurrencyRates:
    | Record<
        string,
        { conversionRate: number | null; usdConversionRate?: number | null }
      >
    | undefined;
}): number | undefined => {
  // For EVM chains this is a ticker (e.g. "ETH", "POL"), for non-EVM chains
  // it's a full CAIP asset type (e.g. "solana:5eykt.../slip44:501")
  const nativeCurrency = chainId
    ? networkConfigurationsByChainId[chainId]?.nativeCurrency
    : undefined;

  // Try the chain's native currency first, then fall back to any entry with
  // both rates. The fallback covers non-EVM chains whose nativeCurrency
  // (a CAIP asset ID) won't exist in the EVM-only currency rates map.
  const evmChainCurrencyEntry = nativeCurrency
    ? evmMultiChainCurrencyRates?.[nativeCurrency]
    : undefined;
  const fallbackEvmCurrencyEntry = Object.values(
    evmMultiChainCurrencyRates ?? {},
  ).find((entry) => entry?.conversionRate && entry?.usdConversionRate);
  const currencyEntry =
    evmChainCurrencyEntry?.conversionRate &&
    evmChainCurrencyEntry?.usdConversionRate
      ? evmChainCurrencyEntry
      : fallbackEvmCurrencyEntry;

  return convertFiatToUsd(
    tokenFiatValue,
    currencyEntry?.conversionRate,
    currencyEntry?.usdConversionRate,
  );
};

export interface CalcTokenFiatValueParams {
  token: BridgeToken | undefined;
  amount: string | undefined;
  evmMultiChainMarketData:
    | Record<
        Hex,
        Record<Hex, { price: number | undefined; lastUpdated?: number }>
      >
    | undefined;
  networkConfigurationsByChainId: Record<Hex, { nativeCurrency: string }>;
  evmMultiChainCurrencyRates:
    | Record<string, { conversionRate: number | null }>
    | undefined;
  nonEvmMultichainAssetRates: ReturnType<typeof selectMultichainAssetsRates>;
}

export type CalcTokenFiatRateParams = Omit<CalcTokenFiatValueParams, 'amount'>;

export const MAX_ASSET_PRICE_AGE_MS = 5 * 60 * 1000;

const isTokenMarketDataFresh = (tokenMarketData?: {
  lastUpdated?: number;
}): boolean =>
  tokenMarketData?.lastUpdated === undefined ||
  Date.now() - tokenMarketData.lastUpdated <= MAX_ASSET_PRICE_AGE_MS;

/**
 * Gets the rate of one token in the user's current fiat currency.
 * @returns The numeric fiat rate, or undefined when price data is unavailable.
 */
export const calcTokenFiatRate = ({
  token,
  evmMultiChainMarketData,
  networkConfigurationsByChainId,
  evmMultiChainCurrencyRates,
  nonEvmMultichainAssetRates,
}: CalcTokenFiatRateParams): number | undefined => {
  if (!token) {
    return undefined;
  }

  if (isNonEvmChainId(token.chainId)) {
    const assetId = token.address as CaipAssetType;
    const rate = nonEvmMultichainAssetRates?.[assetId]?.rate;
    if (rate) {
      return Number(rate);
    }

    return token.currencyExchangeRate;
  }

  const evmChainId = token.chainId as Hex;
  const evmMultiChainExchangeRates = evmMultiChainMarketData?.[evmChainId];
  const checksumTokenAddress = (toChecksumHexAddress(token.address) ??
    token.address) as Hex;
  const evmTokenMarketData = evmMultiChainExchangeRates?.[checksumTokenAddress];

  const nativeCurrency =
    networkConfigurationsByChainId[evmChainId]?.nativeCurrency;
  const multiChainConversionRate =
    evmMultiChainCurrencyRates?.[nativeCurrency]?.conversionRate;

  if (multiChainConversionRate && isNativeAddress(token.address)) {
    return multiChainConversionRate;
  }

  if (
    typeof token.currencyExchangeRate === 'number' &&
    token.currencyExchangeRate > 0
  ) {
    return token.currencyExchangeRate;
  }

  if (
    multiChainConversionRate &&
    evmTokenMarketData?.price &&
    isTokenMarketDataFresh(evmTokenMarketData)
  ) {
    return multiChainConversionRate * evmTokenMarketData.price;
  }

  return undefined;
};

/**
 * Calculates the fiat value of a token amount in the user's current currency
 * Keep this amount-based legacy path separate from calcTokenFiatRate so existing
 * display, balance, and analytics consumers preserve their rounding/fallback behavior.
 * @returns The numeric fiat value (not formatted)
 */
export const calcTokenFiatValue = ({
  token,
  amount,
  evmMultiChainMarketData,
  networkConfigurationsByChainId,
  evmMultiChainCurrencyRates,
  nonEvmMultichainAssetRates,
}: CalcTokenFiatValueParams): number => {
  if (!token || !amount) {
    return 0;
  }

  if (isNonEvmChainId(token.chainId)) {
    const assetId = token.address as CaipAssetType;
    // This rate is asset to fiat. Whatever the user selected display fiat currency is.
    // We don't need to have an additional conversion from native token to fiat.
    const rate = nonEvmMultichainAssetRates?.[assetId]?.rate;
    if (rate) {
      return Number(balanceToFiatNumber(amount, Number(rate), 1));
    }
    return token?.currencyExchangeRate && amount
      ? Number(amount) * token?.currencyExchangeRate
      : 0;
  }

  // EVM
  const evmChainId = token.chainId as Hex;
  const evmMultiChainExchangeRates = evmMultiChainMarketData?.[evmChainId];
  const checksumTokenAddress = (toChecksumHexAddress(token.address) ??
    token.address) as Hex;
  const evmTokenMarketData = evmMultiChainExchangeRates?.[checksumTokenAddress];

  const nativeCurrency =
    networkConfigurationsByChainId[evmChainId]?.nativeCurrency;
  const multiChainConversionRate =
    evmMultiChainCurrencyRates?.[nativeCurrency]?.conversionRate;

  if (multiChainConversionRate && isNativeAddress(token.address)) {
    return Number(balanceToFiatNumber(amount, multiChainConversionRate, 1));
  }

  if (
    typeof token?.currencyExchangeRate === 'number' &&
    token.currencyExchangeRate > 0
  ) {
    return Number(amount) * token.currencyExchangeRate;
  }

  if (
    multiChainConversionRate &&
    evmTokenMarketData?.price &&
    isTokenMarketDataFresh(evmTokenMarketData)
  ) {
    return Number(
      balanceToFiatNumber(
        amount,
        multiChainConversionRate,
        evmTokenMarketData.price,
      ),
    );
  }

  return 0;
};

interface GetDisplayCurrencyValueParams extends CalcTokenFiatValueParams {
  currentCurrency: string;
  tokenFiatRate?: number;
}

export const getDisplayCurrencyValue = ({
  token,
  amount,
  evmMultiChainMarketData,
  networkConfigurationsByChainId,
  evmMultiChainCurrencyRates,
  currentCurrency,
  nonEvmMultichainAssetRates,
  tokenFiatRate,
}: GetDisplayCurrencyValueParams): string => {
  if (!token || !amount) {
    return formatCurrency('0', currentCurrency);
  }

  const currencyValue =
    tokenFiatRate === undefined
      ? calcTokenFiatValue({
          token,
          amount,
          evmMultiChainMarketData,
          networkConfigurationsByChainId,
          evmMultiChainCurrencyRates,
          nonEvmMultichainAssetRates,
        })
      : Number(balanceToFiatNumber(amount, tokenFiatRate, 1));

  if (!Number.isFinite(currencyValue)) {
    return formatCurrency('0', currentCurrency);
  }

  return getFormatters().formatCurrencyWithMinThreshold(
    currencyValue,
    currentCurrency || 'USD',
  );
};

/**
 * Fetches the exchange rates for the tokens against the current currency.
 * @param chainId - The chainId of the tokens
 * @param currency - The currency to fetch the exchange rates in
 * @param options - Optional settings
 * @param options.includeMarketData - When true, returns full MarketDataDetails
 * per token instead of just the price number.
 * @param tokenAddresses - The addresses of the tokens to fetch the exchange rates for
 * @returns Exchange rates (or full market data) for the tokens
 */
export const fetchTokenExchangeRates = async (
  chainId: Hex | CaipChainId,
  currency: string,
  options?: { includeMarketData?: boolean },
  ...tokenAddresses: string[]
) => {
  const withMarketData = options?.includeMarketData === true;

  try {
    // Non-EVM
    if (isNonEvmChainId(chainId) && isCaipChainId(chainId)) {
      const queryParams = new URLSearchParams({
        assetIds: tokenAddresses
          .map((address) => toAssetId(address, chainId))
          .join(','),
        includeMarketData: 'true',
        vsCurrency: currency,
      });
      const url = `https://price.api.cx.metamask.io/v3/spot-prices?${queryParams}`;
      const tokenV3PriceResponse = (await handleFetch(url)) as Record<
        string,
        MarketDataDetails
      >;

      if (withMarketData) {
        return tokenV3PriceResponse;
      }

      return Object.entries(tokenV3PriceResponse).reduce(
        (acc, [k, curr]) => {
          acc[k] = curr.price;
          return acc;
        },
        {} as Record<string, number>,
      );
    }

    // EVM chains
    const checksumAddresses = tokenAddresses.map((address) =>
      safeToChecksumAddress(address),
    );
    if (checksumAddresses.some((address) => !address)) {
      return {};
    }

    if (withMarketData) {
      const marketData = await fetchTokenContractExchangeRates({
        tokenPricesService: new CodefiTokenPricesServiceV2(),
        nativeCurrency: currency,
        tokenAddresses: checksumAddresses as Hex[],
        chainId: formatChainIdToHex(chainId),
        includeMarketData: true,
      });
      return marketData;
    }

    const exchangeRates = (await fetchTokenContractExchangeRates({
      tokenPricesService: new CodefiTokenPricesServiceV2(),
      nativeCurrency: currency,
      tokenAddresses: checksumAddresses as Hex[],
      chainId: formatChainIdToHex(chainId),
    })) as Record<string, number | undefined>;

    return Object.keys(exchangeRates).reduce(
      (acc: Record<string, number | undefined>, address) => {
        acc[address] = exchangeRates[address];
        return acc;
      },
      {},
    );
  } catch (error) {
    return {};
  }
};

/**
 * Fetches the exchange rate for a single token. Only called when the rate is
 * not available in the TokenRatesController (i.e. token is not imported).
 * When includeMarketData is true, returns full MarketDataDetails instead of
 * just the price number.
 */
export const getTokenExchangeRate = async (request: {
  chainId: Hex | CaipChainId;
  tokenAddress: string;
  currency: string;
  includeMarketData?: boolean;
}) => {
  const { chainId, tokenAddress, currency, includeMarketData } = request;

  const result = (await fetchTokenExchangeRates(
    chainId,
    currency,
    { includeMarketData },
    tokenAddress,
  )) as Record<string, number | MarketDataDetails | undefined>;

  const assetId = toAssetId(tokenAddress, formatChainIdToCaip(chainId));
  if (isNonEvmChainId(chainId) && assetId) {
    return result?.[assetId];
  }
  return (
    result?.[toChecksumHexAddress(tokenAddress)] ??
    result?.[tokenAddress.toLowerCase()]
  );
};

/**
 * This extracts a token's exchange rate from the marketData state object
 * These exchange rates are against the native asset of the chain
 * @param chainId - The chainId of the token
 * @param tokenAddress - The address of the token
 * @param marketData - The marketData state object
 * @returns The exchange rate of the token against the native asset of the chain
 */
export const exchangeRateFromMarketData = (
  chainId: Hex | CaipChainId,
  tokenAddress: string,
  marketData?: Record<string, ContractMarketData>,
) =>
  isStrictHexString(tokenAddress) && isStrictHexString(chainId)
    ? marketData?.[chainId]?.[tokenAddress]?.price
    : undefined;
