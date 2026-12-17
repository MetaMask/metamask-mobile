import { type Hex } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { type RootState } from '../../../../../reducers';
import { selectUSDConversionRateByChainId } from '../../../../../selectors/currencyRateController';
import { isNoOpQuote } from '../../../../../selectors/transactionPayController';
import {
  hasUnpricedRequiredAsset,
  isNetworkFeeUnavailable,
} from '../../utils/transaction-pay';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useIsPaidByMetaMask } from './useIsPaidByMetaMask';
import {
  useTransactionPayFiatPayment,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from './useTransactionPayData';

export interface DirectRouteAvailability {
  isDirectRouteUnavailable: boolean;
  isUnavailable: boolean;
}

function useNativeUsdRate(chainId: Hex | undefined): number | null | undefined {
  return useSelector((state: RootState) =>
    chainId &&
    state.engine?.backgroundState?.AssetsController &&
    state.engine?.backgroundState?.NetworkController
      ? selectUSDConversionRateByChainId(state, chainId)
      : undefined,
  );
}

/**
 * Shared availability condition for confirmation fee/total rows and the
 * payment-route alert so rows and error state never disagree.
 */
export function useIsDirectRouteUnavailable(): DirectRouteAvailability {
  const fiatPayment = useTransactionPayFiatPayment();
  const paidByMetaMask = useIsPaidByMetaMask();
  const quotes = useTransactionPayQuotes();
  const rawQuotes = useTransactionPayQuotesRaw();
  const requiredTokens = useTransactionPayRequiredTokens();
  const sourceAmounts = useTransactionPaySourceAmounts();
  const totals = useTransactionPayTotals();
  const transactionMeta = useTransactionMetadataRequest();
  const nativeUsdRate = useNativeUsdRate(transactionMeta?.chainId);

  const isFiatPayment = Boolean(fiatPayment?.selectedPaymentMethodId);
  const executableQuotes =
    quotes ?? rawQuotes?.filter((quote) => !isNoOpQuote(quote));
  const hasQuotes = Boolean(executableQuotes?.length);

  const isFeeUnavailable = isNetworkFeeUnavailable({
    hasQuotes,
    hasSourceAmounts: Boolean(sourceAmounts?.length),
    isFiatPayment,
    paidByMetaMask,
    totals,
    transactionMeta,
  });
  const hasMissingTokenRate =
    !isFiatPayment &&
    hasUnpricedRequiredAsset({
      nativeUsdRate,
      requiredTokens,
      transactionMeta,
    });

  const isUnavailable = isFeeUnavailable || hasMissingTokenRate;

  return {
    isDirectRouteUnavailable: !hasQuotes && !isFiatPayment && isUnavailable,
    isUnavailable,
  };
}
