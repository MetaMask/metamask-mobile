import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import {
  isBitcoinChainId,
  RequestStatus,
  sumAmounts,
  isStellarChainId,
  isTronChainId,
} from '@metamask/bridge-controller';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import type { RootState } from '../../../../../reducers';
import { selectBridgeControllerState } from '../../../../../core/redux/slices/bridge';
import {
  FirstQuoteAbTestVariant,
  QUOTE_FIRST_FEES_AFTER_AB_KEY,
  selectFirstQuoteAbTestVariant,
} from '../../utils/firstQuoteFlushAbTestConfig';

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

  const networkFeeAmount = sumAmounts(
    activeQuote.quote.feeData?.network,
    activeQuote.quote.feeData?.relayer,
  )?.normalizedAmount;
  const networkFee =
    networkFeeAmount === undefined
      ? undefined
      : new BigNumber(networkFeeAmount);

  return (
    networkFeeAmount === undefined ||
    !networkFee?.isFinite() ||
    networkFee.lte(0)
  );
};

export const useIsNetworkFeeUnavailable = (activeQuote: ActiveQuote): boolean =>
  useMemo(() => isQuoteNetworkFeeUnavailable(activeQuote), [activeQuote]);

/**
 * With the quote-first A/B treatment, the controller writes quotes before their fees and
 * keeps quotesLoadingStatus LOADING until every fee lands, so a missing fee while loading
 * is still being computed rather than unavailable.
 */
export const useIsNetworkFeePending = (activeQuote: ActiveQuote): boolean => {
  const isQuoteFirstTreatment = useSelector(
    (state: RootState) =>
      selectFirstQuoteAbTestVariant(state, QUOTE_FIRST_FEES_AFTER_AB_KEY) ===
      FirstQuoteAbTestVariant.Treatment,
  );
  const isQuoteLoading = useSelector(
    (state: RootState) =>
      selectBridgeControllerState(state)?.quotesLoadingStatus ===
      RequestStatus.LOADING,
  );
  const isNetworkFeeUnavailable = useIsNetworkFeeUnavailable(activeQuote);
  return isQuoteFirstTreatment && isQuoteLoading && isNetworkFeeUnavailable;
};
