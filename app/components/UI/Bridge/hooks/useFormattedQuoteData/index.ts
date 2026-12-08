import { useSelector } from 'react-redux';

import { type QuoteResponse } from '@metamask/bridge-controller';
import { useMemo } from 'react';

import type { BridgeToken } from '../../types';
import { selectBridgeFeatureFlags } from '../../../../../core/redux/slices/bridge';
import { fromTokenMinimalUnitString } from '../../../../../util/number/bigint';
import AppConstants from '../../../../../core/AppConstants';
import {
  exceedsPriceImpactErrorThreshold,
  parsePriceImpact,
} from '../../utils/getPriceImpactViewData';
import { useFormatters } from '../../../../hooks/useFormatters';
import { useFormattedNetworkFee } from '../useFormattedNetworkFee';
import { usePriceImpactFiat } from '../usePriceImpactFiat';

/**
 * Hook for formatting quote-related data
 *
 * @param params - The parameters for the hook
 * @param params.activeQuote - The active quote
 * @param params.isActiveQuoteForCurrentTokenPair - Whether the active quote is for the current token pair
 * @param params.quoteParams - The quote parameters
 * @returns The formatted quote data and whether to show a price impact warning
 */
export const useFormattedQuoteData = ({
  activeQuote,
  isActiveQuoteForCurrentTokenPair,
  quoteParams,
}: {
  activeQuote?: QuoteResponse | null;
  isActiveQuoteForCurrentTokenPair: boolean;
  quoteParams: {
    srcAmount?: string;
    srcToken?: BridgeToken;
    destToken?: BridgeToken;
    walletAddress?: string;
    destWalletAddress?: string;
    slippage?: string;
  };
}) => {
  const bridgeFeatureFlags = useSelector(selectBridgeFeatureFlags);

  // Pair mismatch must not zero out formattedQuoteData (expired cache still renders).
  const destTokenAmount =
    activeQuote && quoteParams.destToken && isActiveQuoteForCurrentTokenPair
      ? fromTokenMinimalUnitString(
          activeQuote.quote.dest.amount,
          quoteParams.destToken.decimals,
        )
      : undefined;

  const priceImpactFiat = usePriceImpactFiat(activeQuote);
  const networkFee = useFormattedNetworkFee(activeQuote);
  const slippage = quoteParams.slippage;

  const quoteRate =
    Number(quoteParams.srcAmount) === 0
      ? undefined
      : Number(destTokenAmount) / Number(quoteParams.srcAmount);

  const { formatNumber, formatPercentWithMinThreshold } = useFormatters();

  const formattedQuoteData = useMemo(() => {
    if (!activeQuote) return undefined;

    const { quote, estimatedProcessingTimeInSeconds } = activeQuote;

    const priceImpact = quote.priceData?.priceImpact?.amount;
    let priceImpactPercentage;

    if (priceImpact) {
      priceImpactPercentage = formatPercentWithMinThreshold(
        Number(priceImpact),
      );
    }

    // Formats quote rate to show an appropriate number of decimal places
    // For numbers greater than 1, we show 2 decimal places. Example: 1.23456 -> 1.23
    // For numbers less than 1, we show 3 significant digits. Example: 0.00012345 -> 0.000123
    const formattedQuoteRate = formatNumber(
      quoteRate ?? 0,
      quoteRate && quoteRate > 1
        ? { minimumFractionDigits: 1, maximumFractionDigits: 2 }
        : { minimumSignificantDigits: 2, maximumSignificantDigits: 3 },
    );
    const rate = quoteRate
      ? `1 ${quoteParams.srcToken?.symbol} = ${formattedQuoteRate} ${quoteParams.destToken?.symbol}`
      : '--';

    return {
      networkFee,
      estimatedTime:
        estimatedProcessingTimeInSeconds >= 60
          ? `${Math.ceil(estimatedProcessingTimeInSeconds / 60)} min`
          : `${
              estimatedProcessingTimeInSeconds >= 1
                ? `${estimatedProcessingTimeInSeconds} seconds`
                : '< 1 second'
            }`,
      rate,
      priceImpact: priceImpactPercentage,
      priceImpactFiat,
      slippage: slippage
        ? formatPercentWithMinThreshold(Number(slippage) / 100, {
            minimumFractionDigits: 0,
          })
        : 'Auto',
    };
  }, [
    activeQuote,
    quoteRate,
    quoteParams.srcToken?.symbol,
    quoteParams.destToken?.symbol,
    slippage,
    formatNumber,
    formatPercentWithMinThreshold,
    networkFee,
    priceImpactFiat,
  ]);

  const shouldShowPriceImpactWarning = Boolean(
    activeQuote?.quote.priceData?.priceImpact?.amount !== undefined &&
      bridgeFeatureFlags?.priceImpactThreshold &&
      parsePriceImpact(activeQuote?.quote.priceData?.priceImpact?.amount) >=
        (bridgeFeatureFlags.priceImpactThreshold.warning ??
          AppConstants.BRIDGE.PRICE_IMPACT_WARNING_THRESHOLD),
  );

  const shouldShowPriceImpactError = Boolean(
    exceedsPriceImpactErrorThreshold(
      parsePriceImpact(activeQuote?.quote.priceData?.priceImpact?.amount),
      bridgeFeatureFlags?.priceImpactThreshold?.error,
    ),
  );

  return useMemo(
    () => ({
      destTokenAmount,
      formattedQuoteData,
      shouldShowPriceImpactWarning,
      shouldShowPriceImpactError,
    }),
    [
      destTokenAmount,
      formattedQuoteData,
      shouldShowPriceImpactWarning,
      shouldShowPriceImpactError,
    ],
  );
};
