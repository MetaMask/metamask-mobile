import { useSelector } from 'react-redux';
import { RootState } from '../../../../reducers';
import { useMemo, useCallback } from 'react';
import { formatCardTokenBalance } from '../util/formatCardTokenBalance';
import { Hex } from '@metamask/byte-utils';
import BigNumber from 'bignumber.js';
import { type ExchangeRateResponse } from '@metamask/money-account-balance-service';
import { useQuery } from '@metamask/react-data-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { MoneyAccountBalanceServiceQueryKeys } from '../../Money/queryKeys';
import useMoneyAccountBalance from '../../Money/hooks/useMoneyAccountBalance';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import { FundingStatus, CardFundingToken } from '../types';
import { getAssetBalanceKey } from '../util/getAssetBalanceKey';
import { isPremiumVaultToken } from '../util/vedaToken';
import { selectMoneyAccountPremiumTokenConfig } from '../../../../selectors/cardController';
import { usePremiumVaultExchangeRate } from './usePremiumVaultExchangeRate';
import { useTokensWithBalance } from '../../Bridge/hooks/useTokensWithBalance';
import { isSolanaChainId } from '@metamask/bridge-controller';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import {
  areAddressesEqual,
  safeToChecksumAddress,
} from '../../../../util/address';
import { getStablecoinFiatAmount } from '../util/getStablecoinFiatAmount';
import { getUsdToFiatConversionRate } from '../../Money/utils/moneyActivityFiat';
import { TOKEN_BALANCE_LOADING } from '../../Tokens/constants';
import { safeFormatChainIdToHex } from '../util/safeFormatChainIdToHex';
import { TokenI } from '../../Tokens/types';
import { MarketDataDetails } from '@metamask/assets-controllers';
import { formatWithThreshold } from '../../../../util/assets';
import I18n from '../../../../../locales/i18n';
import { deriveBalanceFromAssetMarketDetails } from '../../Tokens/util';
import { buildTokenIconUrl } from '../util/buildTokenIconUrl';
import {
  getCurrencyRateControllerCurrencyRates,
  getMultichainAssetsRatesControllerConversionRates,
  getTokenRatesControllerMarketData,
  getTokensControllerAllTokens,
} from '../../../../selectors/assets/assets-migration';
import { CARD_CHAIN_IDS } from '../constants';
import { balanceToFiatNumber } from '../../../../util/number/bigint';
import { MUSD_DECIMALS } from '../../Earn/constants/musd';

// Poll the vault exchange rate on the same cadence the Money tab refreshes the
// account balance (which embeds a fresh vmUSD→mUSD value), so the Card's
// "Avail. balance" tracks the Money balance instead of holding a stale rate.
const EXCHANGE_RATE_REFETCH_INTERVAL_MS = 30 * 1000; // 30 seconds

const isDelegatedMoneyAccountEntry = (token: CardFundingToken): boolean =>
  Boolean(token.isMoneyAccountEntry) &&
  (token.fundingStatus === FundingStatus.Enabled ||
    token.fundingStatus === FundingStatus.Limited);

/** Spending caps are human-readable share strings. Blank or non-numeric caps are unreadable. */
const parseNonNegativeShareAmount = (
  value: string | undefined,
): number | undefined => {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) {
    return undefined;
  }
  return parsed;
};

type LiveMoneyAccountDisplay =
  | { state: 'fallback' }
  | { state: 'loading' }
  | { state: 'ready'; musdBalance: number };

/**
 * A delegated Money entry spends vmUSD. The provider snapshot of that balance
 * lags deposits, withdrawals, and a fresh link, so when the card is linked to
 * the Money account on this device the displayed amount is the live vault
 * value capped by the spending limit. A card linked to a Money account that
 * is not on this device keeps the provider balance (Baanx API or the Immersve
 * on-chain read). A not-yet-enabled placeholder stays on the existing path.
 */
const resolveLiveMoneyAccountDisplay = ({
  token,
  moneyAccountAddress,
  withdrawableMusd,
  isMoneyBalanceLoading,
  isMoneyBalanceFetchError,
  shareToMusdRate,
}: {
  token: CardFundingToken;
  moneyAccountAddress: string | undefined;
  withdrawableMusd: BigNumber | undefined;
  isMoneyBalanceLoading: boolean;
  isMoneyBalanceFetchError: boolean;
  shareToMusdRate: number | undefined;
}): LiveMoneyAccountDisplay => {
  const ownsThisMoneyAccount = Boolean(
    token.walletAddress &&
      moneyAccountAddress &&
      areAddressesEqual(token.walletAddress, moneyAccountAddress),
  );
  if (
    !isDelegatedMoneyAccountEntry(token) ||
    !ownsThisMoneyAccount ||
    isMoneyBalanceFetchError
  ) {
    return { state: 'fallback' };
  }

  const capShares = parseNonNegativeShareAmount(token.spendingCap);
  if (capShares === undefined) {
    return { state: 'fallback' };
  }

  // Missing data is not a zero balance. Loading keeps the row off "$0.00".
  if (withdrawableMusd === undefined || !withdrawableMusd.isFinite()) {
    return isMoneyBalanceLoading ? { state: 'loading' } : { state: 'fallback' };
  }

  // The cap is in vault shares. Convert with the vault rate, or 1:1 while that
  // rate is unavailable, then never show more than the card is allowed to spend.
  const capMusd = new BigNumber(capShares).multipliedBy(shareToMusdRate ?? 1);
  const musdBalance = BigNumber.minimum(withdrawableMusd, capMusd);
  return { state: 'ready', musdBalance: musdBalance.toNumber() };
};

/** Market data is keyed by checksum. Skip addresses that are not 20-byte hex. */
const checksummedTokenAddress = (address?: string | null): Hex | undefined => {
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return undefined;
  }
  return safeToChecksumAddress(address);
};

const extractTrailingCurrencyCode = (value: string): string | undefined => {
  const match = value.trim().match(/([A-Za-z]{3})$/);
  return match ? match[1].toUpperCase() : undefined;
};

/**
 * Parses a locale-formatted currency string to a number.
 * Handles both formats:
 * - US/UK: "1,234.56" (comma as thousands separator, dot as decimal)
 * - EU/BR: "1.234,56" or "0,55" (dot as thousands separator, comma as decimal)
 */
const parseLocaleFiatString = (value: string): number => {
  // Remove everything except digits, dots, and commas
  const cleaned = value.replace(/[^0-9.,-]/g, '');

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Both separators present - the last one is the decimal separator
    const lastCommaIndex = cleaned.lastIndexOf(',');
    const lastDotIndex = cleaned.lastIndexOf('.');

    if (lastDotIndex > lastCommaIndex) {
      // Format: 1,234.56 - comma is thousands, dot is decimal
      return parseFloat(cleaned.replace(/,/g, ''));
    }
    // Format: 1.234,56 - dot is thousands, comma is decimal
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  }

  if (hasComma && !hasDot) {
    // Only comma - check if it's decimal separator (followed by 1-2 digits at end)
    const commaMatch = cleaned.match(/,(\d{1,2})$/);
    if (commaMatch) {
      // Format: 0,55 or 1234,56 - comma is decimal separator
      return parseFloat(cleaned.replace(',', '.'));
    }
    // Format: 1,234 - comma is thousands separator
    return parseFloat(cleaned.replace(/,/g, ''));
  }

  // Only dot or no separators - standard parsing
  return parseFloat(cleaned);
};

export interface AssetBalanceInfo {
  asset: TokenI | undefined;
  balanceFiat: string;
  balanceFormatted: string;
  rawFiatNumber: number | undefined;
  rawTokenBalance: number | undefined;
  /** Spendable amount could not be read. Distinct from a known zero. */
  isUnavailable?: boolean;
}

const formatRawTokenBalance = (balance: string, symbol?: string | null) =>
  formatCardTokenBalance(Number.parseFloat(balance.replace(',', '.')), symbol);

/**
 * Hook to retrieve balance information for multiple tokens at once.
 * This is optimized for use cases like the Asset Selection Bottom Sheet
 * where we need to display balances for many tokens simultaneously.
 *
 * Balance logic:
 * - For enabled tokens (with delegation): shows availableBalance (min of remaining allowance and wallet balance)
 * - For non-enabled tokens: shows the user's actual wallet balance from their wallet
 */
export const useAssetBalances = (
  tokens: CardFundingToken[],
): Map<string, AssetBalanceInfo> => {
  const tokensWithBalance = useTokensWithBalance({
    chainIds: CARD_CHAIN_IDS,
  });

  // Get raw state needed for asset lookups - these are stable references from Redux
  const allAssets = useSelector(getTokensControllerAllTokens);
  const networkConfigs = useSelector(
    (state: RootState) =>
      state.engine.backgroundState.NetworkController
        .networkConfigurationsByChainId,
  );
  const currencyRates = useSelector(getCurrencyRateControllerCurrencyRates);
  const marketData = useSelector(getTokenRatesControllerMarketData);
  const conversionRates = useSelector(
    getMultichainAssetsRatesControllerConversionRates,
  );

  // Build the walletAssetsMap in useMemo using raw state
  const walletAssetsMap = useMemo(() => {
    const map = new Map<string, TokenI>();
    tokens
      .filter((token) => token !== undefined)
      .forEach((token) => {
        if (token?.caipChainId && token?.address) {
          const isSolana = isSolanaChainId(token.caipChainId);
          const chainId = isSolana
            ? token.caipChainId
            : (safeFormatChainIdToHex(token.caipChainId) as string);

          // Manually lookup asset from raw state (similar to selectAsset)
          const allTokensForChain = allAssets?.[chainId as Hex];

          let asset: TokenI | undefined;
          if (allTokensForChain) {
            for (const accountTokens of Object.values(allTokensForChain)) {
              const found = (accountTokens as TokenI[])?.find(
                (t) =>
                  t.address?.toLowerCase() === token.address?.toLowerCase(),
              );
              if (found) {
                asset = found;
                break;
              }
            }
          }

          if (asset) {
            const key = `${token.address.toLowerCase()}-${token.caipChainId}`;
            map.set(key, asset);
          }
        }
      });
    return map;
  }, [tokens, allAssets]);

  // Build the exchangeRatesMap in useMemo using raw state
  const exchangeRatesMap = useMemo(() => {
    const map = new Map<
      string,
      { conversionRate: number; marketData: MarketDataDetails | undefined }
    >();

    tokens.forEach((token) => {
      if (token?.caipChainId && !isSolanaChainId(token.caipChainId)) {
        const chainId = safeFormatChainIdToHex(token.caipChainId) as Hex;

        // Get network configuration to find the native currency symbol
        const networkConfig = networkConfigs?.[chainId];
        const nativeCurrency = networkConfig?.nativeCurrency;

        // Use native currency symbol (e.g., "ETH") to look up conversion rate
        const currencyRateEntry = nativeCurrency
          ? currencyRates?.[nativeCurrency]
          : undefined;

        const conversionRate = currencyRateEntry?.conversionRate;

        const checksummedAddress = checksummedTokenAddress(token.address);
        const tokenMarketData = checksummedAddress
          ? marketData?.[chainId]?.[checksummedAddress]
          : undefined;

        // Only require conversionRate to be present (marketData is optional)
        if (conversionRate !== undefined && conversionRate !== null) {
          map.set(`${chainId}-${token.address?.toLowerCase()}`, {
            conversionRate,
            marketData: tokenMarketData,
          });
        }
      }
    });

    return map;
  }, [tokens, networkConfigs, currencyRates, marketData]);

  const currentCurrency = useSelector(selectCurrentCurrency);
  const selectedAccountAddress = useSelector(
    (state: RootState) =>
      selectSelectedInternalAccountByScope(state)('eip155:0')?.address,
  );

  // The Money account funding token is vmUSD — a yield-bearing Veda vault share
  // whose on-chain balance is denominated in shares, not mUSD. Its mUSD value is
  // `shares × exchangeRate`, so we fetch the vault exchange rate to convert it,
  // matching how the Money account balance is derived. Only fetched when a Money
  // account entry is present to avoid an unnecessary RPC read.
  const hasMoneyAccountEntry = useMemo(
    () => tokens.some((token) => token?.isMoneyAccountEntry),
    [tokens],
  );

  const exchangeRateQuery = useQuery({
    queryKey: [MoneyAccountBalanceServiceQueryKeys.GET_EXCHANGE_RATE],
    enabled: hasMoneyAccountEntry,
    refetchInterval: EXCHANGE_RATE_REFETCH_INTERVAL_MS,
  }) as UseQueryResult<ExchangeRateResponse>;

  // Human-readable mUSD-per-vmUSD-share rate (e.g. 1.0002). The raw rate is a
  // uint256 scaled to mUSD decimals, so a value of 1_000_000 means 1.0.
  const vmusdToMusdRate = useMemo<number | undefined>(() => {
    const rawRate = exchangeRateQuery.data?.rate;
    if (!rawRate) {
      return undefined;
    }
    const parsed = new BigNumber(rawRate).shiftedBy(-MUSD_DECIMALS);
    // A non-positive or non-finite rate (e.g. a raw "0") is treated as
    // unavailable so we fall back to the 1:1 share↔mUSD conversion rather than
    // zeroing out the balance.
    return parsed.isFinite() && parsed.isGreaterThan(0)
      ? parsed.toNumber()
      : undefined;
  }, [exchangeRateQuery.data]);

  // pvmUSD shares have their own rate. Valuing them at the standard vault's
  // rate would show the wrong amount.
  const premiumConfig = useSelector(selectMoneyAccountPremiumTokenConfig);
  const hasPremiumEntry = useMemo(
    () =>
      tokens.some(
        (token) =>
          token?.isMoneyAccountEntry &&
          isPremiumVaultToken(token, premiumConfig),
      ),
    [tokens, premiumConfig],
  );
  const { rate: pvmusdToMusdRate, isPending: isPremiumRatePending } =
    usePremiumVaultExchangeRate({ enabled: hasPremiumEntry });

  const moneyAccountAddress = useSelector(selectMoneyAccountDisplayAddress);
  // Same query the Money tab observes, so this adds no second balance fetch
  // while that tab is already polling. `withdrawableMusd` is vault vmUSD valued
  // in mUSD — the asset the card spends — and excludes liquid mUSD.
  const {
    withdrawableMusd,
    isBalanceLoading: isMoneyBalanceLoading,
    isBalanceFetchError: isMoneyBalanceFetchError,
  } = useMoneyAccountBalance({ enabled: hasMoneyAccountEntry });

  // Helper: Determine which balance to use based on token state
  const determineBalanceToUse = useCallback(
    (
      token: CardFundingToken,
      filteredToken: TokenI | undefined,
      walletAsset: TokenI | undefined,
    ): {
      balance: string;
      source: 'availableBalance' | 'filteredToken' | 'walletAsset';
      isUnavailable: boolean;
    } => {
      const known = (
        balance: string,
        source: 'availableBalance' | 'filteredToken' | 'walletAsset',
      ): {
        balance: string;
        source: 'availableBalance' | 'filteredToken' | 'walletAsset';
        isUnavailable: boolean;
      } => ({ balance, source, isUnavailable: false });

      const isEnabled =
        token.fundingStatus === FundingStatus.Enabled ||
        token.fundingStatus === FundingStatus.Limited;
      const ownedBySelectedAccount = Boolean(
        token.walletAddress &&
          selectedAccountAddress &&
          areAddressesEqual(token.walletAddress, selectedAccountAddress),
      );

      if (isEnabled) {
        // Token is enabled/delegated - use availableBalance
        if (token.spendableBalance) {
          return known(token.spendableBalance, 'availableBalance');
        }
        // An unread balance for another owner (or the Money account) is not
        // this wallet's balance, and it is not zero.
        if (token.isMoneyAccountEntry || !ownedBySelectedAccount) {
          return {
            balance: '',
            source: 'availableBalance',
            isUnavailable: true,
          };
        }
        if (filteredToken?.balance) {
          return known(filteredToken.balance, 'filteredToken');
        }
        if (walletAsset?.balance) {
          return known(walletAsset.balance, 'walletAsset');
        }
        return known('0', 'availableBalance');
      }

      // Token is not enabled - use actual wallet balance
      if (filteredToken?.balance) {
        return known(filteredToken.balance, 'filteredToken');
      }
      if (walletAsset?.balance) {
        return known(walletAsset.balance, 'walletAsset');
      }
      return known('0', 'availableBalance');
    },
    [selectedAccountAddress],
  );

  // Helper: Calculate fiat for Solana tokens
  const calculateSolanaFiat = useCallback(
    (
      token: CardFundingToken,
      balanceToUse: string,
    ): { balanceFiat: string; rawFiatNumber: number | undefined } => {
      const assetKey =
        `${token.caipChainId}/token:${token.address}` as `${string}:${string}/${string}:${string}`;
      const assetConversionRate = conversionRates?.[assetKey];

      if (assetConversionRate) {
        const normalizedBalanceForFiat = balanceToUse.replace(',', '.');
        const balanceFiatCalculation = Number(
          balanceToFiatNumber(
            normalizedBalanceForFiat,
            Number(assetConversionRate.rate),
            1,
          ),
        );

        const balanceFiat = formatWithThreshold(
          balanceFiatCalculation,
          0.01,
          I18n.locale,
          {
            style: 'currency',
            currency: currentCurrency?.toUpperCase() || 'USD',
          },
        );

        return { balanceFiat, rawFiatNumber: balanceFiatCalculation };
      }

      // Fallback: Check if balance is actually zero
      const balanceNum = parseFloat(balanceToUse.replace(',', '.'));
      if (balanceNum === 0 || isNaN(balanceNum)) {
        // Show $0.00 for zero balances
        const balanceFiat = formatWithThreshold(0, 0.01, I18n.locale, {
          style: 'currency',
          currency: currentCurrency?.toUpperCase() || 'USD',
        });

        return {
          balanceFiat,
          rawFiatNumber: 0,
        };
      }

      // If we have a real balance but no conversion rate, show balance with symbol
      // This prevents showing $0.00 for tokens with actual value
      return {
        balanceFiat: formatRawTokenBalance(balanceToUse, token.symbol),
        rawFiatNumber: undefined,
      };
    },
    [conversionRates, currentCurrency],
  );

  // Helper: Calculate fiat with market data
  const calculateFiatFromMarketData = useCallback(
    (
      balanceToUse: string,
      conversionRate: number,
      tokenPrice: number,
    ): { balanceFiat: string; rawFiatNumber: number } => {
      const normalizedBalance = balanceToUse.replace(',', '.');
      const balanceFiatCalculation = Number(
        balanceToFiatNumber(normalizedBalance, conversionRate, tokenPrice),
      );

      const balanceFiat = formatWithThreshold(
        balanceFiatCalculation,
        0.01,
        I18n.locale,
        {
          style: 'currency',
          currency: currentCurrency?.toUpperCase() || 'USD',
        },
      );

      return { balanceFiat, rawFiatNumber: balanceFiatCalculation };
    },
    [currentCurrency],
  );

  // Helper: Calculate proportional fiat
  const calculateProportionalFiat = useCallback(
    (
      balanceToUse: string,
      walletAsset: TokenI,
    ): { balanceFiat: string; rawFiatNumber: number | undefined } => {
      const walletBalanceNum = parseFloat(
        (walletAsset.balance || '0').replace(/[^0-9.]/g, ''),
      );
      const balanceToUseNum = parseFloat(balanceToUse.replace(',', '.'));
      const walletBalanceFiatNum = parseFloat(
        (walletAsset.balanceFiat || '0').replace(/[^0-9.-]/g, ''),
      );

      if (walletBalanceNum > 0 && balanceToUseNum > 0) {
        const proportionalFiat =
          (balanceToUseNum / walletBalanceNum) * walletBalanceFiatNum;

        const balanceFiat = formatWithThreshold(
          proportionalFiat,
          0.01,
          I18n.locale,
          {
            style: 'currency',
            currency: currentCurrency?.toUpperCase() || 'USD',
          },
        );

        return { balanceFiat, rawFiatNumber: proportionalFiat };
      }

      return { balanceFiat: '', rawFiatNumber: undefined };
    },
    [currentCurrency],
  );

  // Helper: Calculate fiat for EVM tokens
  const calculateEvmFiat = useCallback(
    (
      _token: CardFundingToken,
      balanceToUse: string,
      balanceSource: 'availableBalance' | 'filteredToken' | 'walletAsset',
      chainId: Hex,
      rates:
        | { conversionRate: number; marketData: MarketDataDetails | undefined }
        | undefined,
      filteredToken: TokenI | undefined,
      walletAsset: TokenI | undefined,
    ): { balanceFiat: string; rawFiatNumber: number | undefined } => {
      // Primary: Calculate fiat value from market data
      if (
        rates?.conversionRate &&
        rates.conversionRate > 0 &&
        rates.marketData?.price
      ) {
        return calculateFiatFromMarketData(
          balanceToUse,
          rates.conversionRate,
          rates.marketData.price,
        );
      }

      // Must run before the filteredToken/walletAsset paths: without market
      // data those report "$0.00" for a real balance, so a USD-pegged token
      // falls back to 1 token = 1 USD instead.
      if (_token.assumeUsdParity) {
        const parityBalance = parseFloat(balanceToUse.replace(',', '.'));
        if (!isNaN(parityBalance)) {
          const fiatAmount = getStablecoinFiatAmount(
            parityBalance,
            getUsdToFiatConversionRate(currencyRates),
          );
          if (fiatAmount === undefined) {
            return { balanceFiat: '', rawFiatNumber: undefined };
          }
          const balanceFiat = formatWithThreshold(
            fiatAmount,
            0.01,
            I18n.locale,
            {
              style: 'currency',
              currency: currentCurrency?.toUpperCase() || 'USD',
            },
          );
          return { balanceFiat, rawFiatNumber: fiatAmount };
        }
      }

      // Use pre-calculated fiat from filtered token
      if (balanceSource === 'filteredToken' && filteredToken?.balanceFiat) {
        // Handle special strings like "tokenRateUndefined" or "tokenBalanceLoading"
        if (
          filteredToken.balanceFiat === 'tokenRateUndefined' ||
          filteredToken.balanceFiat === 'tokenBalanceLoading'
        ) {
          // Check if balance is zero
          const balanceNum = parseFloat(balanceToUse.replace(',', '.'));
          if (balanceNum === 0 || isNaN(balanceNum)) {
            const balanceFiat = formatWithThreshold(0, 0.01, I18n.locale, {
              style: 'currency',
              currency: currentCurrency?.toUpperCase() || 'USD',
            });
            return { balanceFiat, rawFiatNumber: 0 };
          }

          // Non-zero balance but no rate - show token balance
          return {
            balanceFiat: formatRawTokenBalance(balanceToUse, _token.symbol),
            rawFiatNumber: undefined,
          };
        }

        // Parse the numeric value and reformat it properly
        // Handle locale-formatted numbers (e.g., "US$ 0,55" or "$1,234.56")
        const rawFiatNumber = parseLocaleFiatString(filteredToken.balanceFiat);

        if (!isNaN(rawFiatNumber)) {
          const originalCurrencyCode = extractTrailingCurrencyCode(
            filteredToken.balanceFiat,
          );

          // Use the detected currency code if available, otherwise use current currency
          const currencyToUse =
            originalCurrencyCode || currentCurrency?.toUpperCase() || 'USD';

          const balanceFiat = formatWithThreshold(
            rawFiatNumber,
            0.01,
            I18n.locale,
            {
              style: 'currency',
              currency: currencyToUse,
            },
          );

          return { balanceFiat, rawFiatNumber };
        }
      }

      // Use pre-calculated fiat from wallet asset
      if (balanceSource === 'walletAsset' && walletAsset?.balanceFiat) {
        // Handle special strings like "tokenRateUndefined" or "tokenBalanceLoading"
        if (
          walletAsset.balanceFiat === 'tokenRateUndefined' ||
          walletAsset.balanceFiat === 'tokenBalanceLoading'
        ) {
          // Check if balance is zero
          const balanceNum = parseFloat(balanceToUse.replace(',', '.'));
          if (balanceNum === 0 || isNaN(balanceNum)) {
            const balanceFiat = formatWithThreshold(0, 0.01, I18n.locale, {
              style: 'currency',
              currency: currentCurrency?.toUpperCase() || 'USD',
            });
            return { balanceFiat, rawFiatNumber: 0 };
          }

          // Non-zero balance but no rate - show token balance
          return {
            balanceFiat: formatRawTokenBalance(balanceToUse, _token.symbol),
            rawFiatNumber: undefined,
          };
        }

        // Parse the numeric value and reformat it properly
        // Handle locale-formatted numbers (e.g., "US$ 0,55" or "$1,234.56")
        const rawFiatNumber = parseLocaleFiatString(walletAsset.balanceFiat);

        if (!isNaN(rawFiatNumber)) {
          const originalCurrencyCode = extractTrailingCurrencyCode(
            walletAsset.balanceFiat,
          );

          // Use the detected currency code if available, otherwise use current currency
          const currencyToUse =
            originalCurrencyCode || currentCurrency?.toUpperCase() || 'USD';

          const balanceFiat = formatWithThreshold(
            rawFiatNumber,
            0.01,
            I18n.locale,
            {
              style: 'currency',
              currency: currencyToUse,
            },
          );

          return { balanceFiat, rawFiatNumber };
        }
      }

      // For availableBalance with rates but no market data price
      // Try deriveBalanceFromAssetMarketDetails even without walletAsset
      if (
        balanceSource === 'availableBalance' &&
        rates?.conversionRate &&
        rates.conversionRate > 0
      ) {
        const normalizedBalance = balanceToUse.replace(',', '.');

        // Create mock asset from walletAsset if available, otherwise from token data
        const mockAsset: TokenI = walletAsset
          ? {
              ...walletAsset,
              balance: normalizedBalance,
              balanceFiat: undefined,
            }
          : ({
              address: _token.address ?? '',
              symbol: _token.symbol ?? '',
              decimals: _token.decimals ?? 0,
              name: _token.name ?? _token.symbol ?? '',
              balance: normalizedBalance,
              balanceFiat: undefined,
              chainId,
              isETH: false,
              aggregators: [],
              image: buildTokenIconUrl(
                _token.caipChainId,
                _token.address ?? '',
              ),
              logo: buildTokenIconUrl(_token.caipChainId, _token.address ?? ''),
            } as TokenI);

        const allMarketDataForChain = marketData?.[chainId] || {};

        const derivedBalance = deriveBalanceFromAssetMarketDetails(
          mockAsset,
          allMarketDataForChain,
          {},
          rates.conversionRate,
          currentCurrency?.toLowerCase() || 'usd',
        );

        if (
          derivedBalance.balanceFiat &&
          derivedBalance.balanceFiat !== 'tokenRateUndefined' &&
          derivedBalance.balanceFiat !== 'tokenBalanceLoading' &&
          derivedBalance.balanceFiatCalculation !== undefined
        ) {
          const balanceFiat = formatWithThreshold(
            derivedBalance.balanceFiatCalculation,
            0.01,
            I18n.locale,
            {
              style: 'currency',
              currency: currentCurrency?.toUpperCase() || 'USD',
            },
          );

          return {
            balanceFiat,
            rawFiatNumber: derivedBalance.balanceFiatCalculation,
          };
        }
      }

      // Fallback: Proportional calculation
      if (
        balanceSource === 'availableBalance' &&
        walletAsset?.balanceFiat &&
        walletAsset?.balance
      ) {
        const result = calculateProportionalFiat(balanceToUse, walletAsset);
        if (result.balanceFiat) {
          return result;
        }
      }

      // Last resort: Check if balance is actually zero
      const balanceNum = parseFloat(balanceToUse.replace(',', '.'));
      if (balanceNum === 0 || isNaN(balanceNum)) {
        // Show $0.00 for zero balances
        const balanceFiat = formatWithThreshold(0, 0.01, I18n.locale, {
          style: 'currency',
          currency: currentCurrency?.toUpperCase() || 'USD',
        });

        return {
          balanceFiat,
          rawFiatNumber: 0,
        };
      }

      // If we have a real balance but no price data, show balance with symbol
      // This prevents showing $0.00 for tokens with actual value
      return {
        balanceFiat: formatRawTokenBalance(balanceToUse, _token.symbol),
        rawFiatNumber: undefined,
      };
    },
    [
      calculateFiatFromMarketData,
      calculateProportionalFiat,
      marketData,
      currencyRates,
      currentCurrency,
    ],
  );

  // Helper: Build asset object
  const buildAssetObject = useCallback(
    (
      token: CardFundingToken,
      balanceToUse: string,
      balanceFiat: string,
      assetChainId: string,
    ): TokenI | undefined => {
      if (!token) return undefined;

      const iconUrl = token.caipChainId
        ? buildTokenIconUrl(token.caipChainId, token.address ?? '')
        : undefined;

      return {
        ...token,
        image: iconUrl,
        logo: iconUrl,
        isETH: false,
        aggregators: [],
        balance: balanceToUse,
        balanceFiat,
        chainId: assetChainId,
      } as TokenI;
    },
    [],
  );

  // Create a map of asset balances
  const balancesMap = useMemo<Map<string, AssetBalanceInfo>>(() => {
    const map = new Map<string, AssetBalanceInfo>();

    tokens.forEach((token) => {
      if (!token?.caipChainId) {
        return;
      }

      // Create a unique key for this token
      const tokenKey = getAssetBalanceKey(token);
      const isSolana = isSolanaChainId(token.caipChainId);

      // Get asset address and chain ID
      const assetAddress = isSolana
        ? `${token.caipChainId}/token:${token.address}`
        : token.address?.toLowerCase();
      const assetChainId = isSolana
        ? token.caipChainId
        : safeFormatChainIdToHex(token.caipChainId);

      // A live Money read replaces an empty provider snapshot, which would
      // otherwise render as unavailable ("—") or a stale spendable balance.
      const isPremiumEntry =
        Boolean(token.isMoneyAccountEntry) &&
        isPremiumVaultToken(token, premiumConfig);
      const shareToMusdRate = isPremiumEntry
        ? pvmusdToMusdRate
        : vmusdToMusdRate;
      const liveMoney = resolveLiveMoneyAccountDisplay({
        token,
        moneyAccountAddress,
        withdrawableMusd,
        isMoneyBalanceLoading,
        isMoneyBalanceFetchError,
        shareToMusdRate,
      });
      if (liveMoney.state === 'loading') {
        map.set(tokenKey, {
          asset: buildAssetObject(
            token,
            '',
            TOKEN_BALANCE_LOADING,
            assetChainId,
          ),
          balanceFiat: TOKEN_BALANCE_LOADING,
          balanceFormatted: TOKEN_BALANCE_LOADING,
          rawFiatNumber: undefined,
          rawTokenBalance: undefined,
        });
        return;
      }
      if (liveMoney.state === 'ready') {
        const { musdBalance } = liveMoney;
        const balanceFiat = formatWithThreshold(
          musdBalance,
          0.01,
          I18n.locale,
          {
            style: 'currency',
            currency: 'USD',
          },
        );
        const balanceAmount = musdBalance.toString();
        map.set(tokenKey, {
          asset: buildAssetObject(
            token,
            balanceAmount,
            balanceFiat,
            assetChainId,
          ),
          balanceFiat,
          // Card Home treats a zero raw token balance as nothing to spend.
          // This figure is mUSD, which is what the card can actually spend.
          balanceFormatted: formatCardTokenBalance(
            musdBalance,
            token.displaySymbol ?? token.symbol,
          ),
          rawFiatNumber: musdBalance,
          rawTokenBalance: musdBalance,
        });
        return;
      }

      // Find the token in tokensWithBalance
      // Note: tokensWithBalance uses hex chainId (e.g., "0xe708") while token has CAIP chainId (e.g., "eip155:59144")
      // We need to use assetChainId which is already normalized to the correct format
      // Also need case-insensitive address comparison since tokensWithBalance may have checksum addresses
      const filteredToken = tokensWithBalance.find(
        (t) =>
          t.address?.toLowerCase() === assetAddress?.toLowerCase() &&
          t.chainId === assetChainId,
      );

      // Get wallet asset as fallback
      const walletAssetKey = `${token.address?.toLowerCase()}-${token.caipChainId}`;
      const walletAsset = walletAssetsMap.get(walletAssetKey);

      // Determine which balance to use
      const {
        balance: balanceToUse,
        source: balanceSource,
        isUnavailable,
      } = determineBalanceToUse(
        token,
        filteredToken as TokenI | undefined,
        walletAsset,
      );

      if (isUnavailable) {
        map.set(tokenKey, {
          asset: buildAssetObject(token, '', '', assetChainId),
          balanceFiat: '',
          balanceFormatted: '',
          rawFiatNumber: undefined,
          rawTokenBalance: undefined,
          isUnavailable: true,
        });
        return;
      }

      // Calculate fiat value
      let balanceFiat = '';
      let rawFiatNumber: number | undefined;

      if (isSolana) {
        const result = calculateSolanaFiat(token, balanceToUse);
        balanceFiat = result.balanceFiat;
        rawFiatNumber = result.rawFiatNumber;
      } else {
        const chainId = assetChainId as Hex;
        const ratesKey = `${chainId}-${token.address?.toLowerCase()}`;
        const rates = exchangeRatesMap.get(ratesKey);

        const result = calculateEvmFiat(
          token,
          balanceToUse,
          balanceSource,
          chainId,
          rates,
          filteredToken as TokenI | undefined,
          walletAsset,
        );
        balanceFiat = result.balanceFiat;
        rawFiatNumber = result.rawFiatNumber;
      }

      // Normalize and format balance
      const normalizedBalance = (balanceToUse || '0').replace(',', '.');
      const rawTokenBalance = parseFloat(normalizedBalance);
      let balanceFormatted = formatCardTokenBalance(
        rawTokenBalance,
        token.symbol,
      );

      if (token.isMoneyAccountEntry) {
        const ratePending = isPremiumEntry
          ? isPremiumRatePending
          : exchangeRateQuery.data === undefined &&
            exchangeRateQuery.isFetching;
        if (ratePending) {
          balanceFiat = TOKEN_BALANCE_LOADING;
          balanceFormatted = TOKEN_BALANCE_LOADING;
          rawFiatNumber = undefined;
        } else {
          const safeBalance = Number.isNaN(rawTokenBalance)
            ? 0
            : rawTokenBalance;
          // The entry is a vault share, so convert it to its mUSD value via the
          // vault exchange rate (falling back to 1:1 when the rate is unavailable).
          // mUSD is a USD-pegged stablecoin, so the mUSD amount IS the dollar
          // value — we render it as USD 1:1 rather than through live market data,
          // exactly as the Money account balance does (`moneyFormatUsd`). This
          // keeps the Card "Avail. balance" identical to the Money balance for the
          // same vmUSD position.
          const musdBalance =
            shareToMusdRate !== undefined
              ? safeBalance * shareToMusdRate
              : safeBalance;
          balanceFiat = formatWithThreshold(musdBalance, 0.01, I18n.locale, {
            style: 'currency',
            currency: 'USD',
          });
          rawFiatNumber = musdBalance;
          balanceFormatted = formatCardTokenBalance(
            musdBalance,
            token.displaySymbol ?? token.symbol,
          );
        }
      }

      // Build asset object
      const asset = buildAssetObject(
        token,
        balanceToUse,
        balanceFiat,
        assetChainId,
      );

      map.set(tokenKey, {
        asset,
        balanceFiat,
        balanceFormatted,
        rawFiatNumber,
        rawTokenBalance,
      });
    });

    return map;
  }, [
    tokens,
    tokensWithBalance,
    exchangeRatesMap,
    walletAssetsMap,
    determineBalanceToUse,
    calculateSolanaFiat,
    calculateEvmFiat,
    buildAssetObject,
    exchangeRateQuery.data,
    exchangeRateQuery.isFetching,
    vmusdToMusdRate,
    pvmusdToMusdRate,
    isPremiumRatePending,
    premiumConfig,
    moneyAccountAddress,
    withdrawableMusd,
    isMoneyBalanceLoading,
    isMoneyBalanceFetchError,
  ]);

  return balancesMap;
};
