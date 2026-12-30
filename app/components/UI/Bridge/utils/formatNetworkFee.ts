import {
  type QuoteResponse,
  sumAmounts,
  type DeepPartial,
  hasNetworkFee,
} from '@metamask/bridge-controller';
import formatFiat from '../../../../util/formatFiat';
import { BigNumber } from 'bignumber.js';
import { isGaslessQuote } from './isGaslessQuote';

export const formatNetworkFee = (
  currency: string,
  quote?: DeepPartial<QuoteResponse> | null,
) => {
  if (!quote) return '-';

  const fee = isGaslessQuote(quote.quote)
    ? sumAmounts(quote.quote?.feeData?.txFee)
    : sumAmounts(quote.quote?.feeData?.network);

  if (!quote.quote || !hasNetworkFee(quote.quote) || !fee?.valueInCurrency)
    return '-';

  return formatFiat(new BigNumber(fee.valueInCurrency), currency);
};
