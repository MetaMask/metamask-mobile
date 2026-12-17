import i18n, { strings } from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';
import { TokenStatKey, type TokenStatValues } from '../../constants/tokenStats';
import {
  getLiquidityToMarketCapRatio,
  isLowLiquidityToMarketCapRatio,
} from '../liquidityToMarketCap';
import {
  formatCompactFiat,
  formatCompactNumber,
  formatPercent,
  formatPriceRange,
  formatTaxPair,
} from '../statBarFormat';
import type { RawTokenStats } from './types';

/** The one currency the security data's USD figures need no conversion for. */
const USD_CURRENCY_CODE = 'usd';

/**
 * Widened past `string` on purpose: the currency selector resolves to nothing
 * until the controller has state, and a stat bar must not crash the screen
 * over a missing display currency.
 */
const isUsdCurrency = (currencyCode: string | undefined): boolean =>
  currencyCode?.toLowerCase() === USD_CURRENCY_CODE;

/**
 * Decimal places on the plain percentages.
 *
 * Top 10 and LP burned/locked read as headline figures, where one decimal is
 * enough and a second would imply precision the source does not have.
 */
const PERCENT_DECIMALS = 1;
/** Liq/MC sits in single-digit percentages, where the second decimal carries. */
const LIQUIDITY_TO_MARKET_CAP_DECIMALS = 2;

export interface FormatTokenStatsOptions {
  currentCurrency: string;
  /** True while the market-data fetch is in flight. */
  isMarketDataLoading: boolean;
}

/**
 * The creation date, in the user's selected language.
 *
 * Formatted in UTC rather than device time. Blockaid timestamps land on
 * midnight UTC, so rendering them locally moves a token's birthday a day
 * earlier for every user west of Greenwich.
 */
const formatCreated = (created: string | null): string | null => {
  if (!created) {
    return null;
  }
  const date = new Date(created);
  return Number.isNaN(date.getTime())
    ? null
    : getIntlDateTimeFormatter(i18n.locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(date);
};

/**
 * How many volume-manipulation flags fired, worded rather than counted.
 *
 * Always a string: "none detected" is a real reading here, because these
 * featureIds are ones Blockaid states explicitly rather than ones we infer
 * from silence.
 */
const formatVolumeFlags = (count: number): string =>
  count === 0
    ? strings('token_details_v1.security_tab.values.none_detected')
    : strings('token_details_v1.security_tab.values.detected', { count });

/**
 * Turns unformatted readings into the display record both the stat bar and
 * the Security tab read.
 *
 * Liquidity arrives in USD. For anyone not already on USD it cannot be
 * labelled until the conversion rate arrives, so it falls back to the price
 * API's own liquidity, and loads on the market-data schedule. Liq/MC is
 * calculated here from whichever liquidity won.
 *
 * @param raw - Readings from `resolveTokenStats`, optionally overlaid with live data.
 * @param options - Display currency and market-data loading state.
 * @returns Formatted values keyed by stat.
 */
export const formatTokenStats = (
  raw: RawTokenStats,
  { currentCurrency, isMarketDataLoading }: FormatTokenStatsOptions,
): TokenStatValues => {
  // A rate of 1 is only correct for a user already on USD. For anyone else
  // an underivable rate means the figure cannot be labelled, so liquidity
  // waits on the market data rather than showing dollars wearing a euro sign.
  const usdToSelected =
    raw.usdToSelectedRate ?? (isUsdCurrency(currentCurrency) ? 1 : null);
  const liquidityInSelectedCurrency =
    raw.liquidityUsd == null || usdToSelected == null
      ? null
      : raw.liquidityUsd * usdToSelected;
  const liquidity = liquidityInSelectedCurrency ?? raw.fallbackLiquidity;
  // Blockaid's trade volume is in USD too, so it gets the same conversion.
  const volume24h =
    raw.volume24h ??
    (raw.fallbackVolume24hUsd == null || usdToSelected == null
      ? null
      : raw.fallbackVolume24hUsd * usdToSelected);

  const liquidityToMarketCapRatio = getLiquidityToMarketCapRatio(
    liquidity,
    raw.marketCap,
  );

  return {
    [TokenStatKey.MarketCap]: {
      value: formatCompactFiat(raw.marketCap, currentCurrency),
      isLoading: isMarketDataLoading,
    },
    // Security- or stream-sourced, but its conversion rate is not, so it waits
    // on the market data the same way the cells above it do.
    [TokenStatKey.Liquidity]: {
      value: formatCompactFiat(liquidity, currentCurrency),
      isLoading: isMarketDataLoading,
    },
    [TokenStatKey.Volume24h]: {
      value: formatCompactFiat(volume24h, currentCurrency),
      isLoading: isMarketDataLoading,
    },
    [TokenStatKey.Holders]: {
      value: formatCompactNumber(raw.holders),
    },
    [TokenStatKey.Top10]: {
      value: formatPercent(raw.top10Pct, PERCENT_DECIMALS),
    },
    [TokenStatKey.LiquidityToMarketCap]: {
      value: formatPercent(
        liquidityToMarketCapRatio == null
          ? null
          : liquidityToMarketCapRatio * 100,
        LIQUIDITY_TO_MARKET_CAP_DECIMALS,
      ),
      isWarning: isLowLiquidityToMarketCapRatio(liquidityToMarketCapRatio),
      isLoading: isMarketDataLoading,
    },
    [TokenStatKey.Tax]: {
      value: formatTaxPair(raw.taxBuy, raw.taxSell),
    },
    [TokenStatKey.HighLow24h]: {
      value: formatPriceRange(raw.high1d, raw.low1d, currentCurrency),
      isLoading: isMarketDataLoading,
    },
    [TokenStatKey.CirculatingSupply]: {
      value: formatCompactNumber(raw.circulatingSupply),
      isLoading: isMarketDataLoading,
    },
    /**
     * Labelled "LP burned/locked" but `lockedLiquidityPct` measures locking
     * alone, which is all the payload carries.
     */
    [TokenStatKey.LpBurnedLocked]: {
      value: formatPercent(raw.lpLockedPct, PERCENT_DECIMALS),
    },
    [TokenStatKey.PrimaryPool]: { value: raw.primaryPool },
    [TokenStatKey.VolumeFlags]: {
      value: formatVolumeFlags(raw.volumeFlagCount),
    },
    [TokenStatKey.ListedOnExchange]: {
      value: strings(
        raw.listedOnExchange
          ? 'token_details_v1.security_tab.values.yes'
          : 'token_details_v1.security_tab.values.no',
      ),
    },
    [TokenStatKey.Created]: { value: formatCreated(raw.created) },
  };
};
