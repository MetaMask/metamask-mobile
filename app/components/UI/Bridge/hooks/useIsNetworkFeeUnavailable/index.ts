import { useMemo } from 'react';
import { hasNetworkFee } from '@metamask/bridge-controller';
import { useBridgeQuoteData } from '../useBridgeQuoteData';

type ActiveQuote = ReturnType<typeof useBridgeQuoteData>['activeQuote'];

export const isQuoteNetworkFeeUnavailable = (
  activeQuote: ActiveQuote,
): boolean => {
  if (!activeQuote) {
    return false;
  }

  return !hasNetworkFee(activeQuote.quote);
};

export const useIsNetworkFeeUnavailable = (activeQuote: ActiveQuote): boolean =>
  useMemo(() => isQuoteNetworkFeeUnavailable(activeQuote), [activeQuote]);
