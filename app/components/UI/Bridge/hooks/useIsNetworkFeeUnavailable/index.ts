import { useMemo } from 'react';
import {
  hasNetworkFee,
  isBitcoinChainId,
  isStellarChainId,
  isTronChainId,
} from '@metamask/bridge-controller';
import { useBridgeQuoteData } from '../useBridgeQuoteData';

type ActiveQuote = ReturnType<typeof useBridgeQuoteData>['activeQuote'];

export const isQuoteNetworkFeeUnavailable = (
  activeQuote: ActiveQuote,
): boolean => {
  const sourceChainId = activeQuote?.chainId;

  if (
    !sourceChainId ||
    (!isBitcoinChainId(sourceChainId) &&
      !isTronChainId(sourceChainId) &&
      !isStellarChainId(sourceChainId))
  ) {
    return false;
  }

  return !hasNetworkFee(activeQuote.quote);
};

export const useIsNetworkFeeUnavailable = (activeQuote: ActiveQuote): boolean =>
  useMemo(() => isQuoteNetworkFeeUnavailable(activeQuote), [activeQuote]);
