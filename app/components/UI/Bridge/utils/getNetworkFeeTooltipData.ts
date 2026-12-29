import {
  BRIDGE_QUOTE_MAX_RETURN_DIFFERENCE_PERCENTAGE,
  sumAmounts,
  type DeepPartial,
  type QuoteResponse,
} from '@metamask/bridge-controller';
import { strings } from '../../../../../locales/i18n';
import { isGaslessQuote } from './isGaslessQuote';

export const getNetworkFeeTooltipData = (
  quote?: DeepPartial<QuoteResponse['quote']> | null,
  feeToken?: string,
  networkToken?: string,
) => {
  const sent = Number(quote?.src?.valueInCurrency);
  const isHighFee =
    sent > 0 &&
    Number(quote?.priceData?.adjustedReturn?.valueInCurrency) <
      (1 - BRIDGE_QUOTE_MAX_RETURN_DIFFERENCE_PERCENTAGE) * sent;
  const isGasless = isGaslessQuote(quote);
  const fee = sumAmounts(
    isGasless ? quote?.feeData?.txFee : quote?.feeData?.network,
  );
  const percent = Math.round(
    (Number(fee?.usd) / Number(quote?.dest?.usd)) * 100,
  );
  const showPercent = isHighFee && Number.isFinite(percent);

  if (isGasless && feeToken && networkToken) {
    return {
      isHighFee,
      tooltipContent: strings(
        showPercent
          ? 'bridge.network_fee_info_content_gasless_high_fee'
          : 'bridge.network_fee_info_content_gasless',
        { feeToken, networkToken, percent },
      ),
    };
  }

  return {
    isHighFee,
    tooltipContent: strings(
      showPercent
        ? 'bridge.network_fee_info_content_high_fee'
        : 'bridge.network_fee_info_content',
      { percent },
    ),
  };
};
