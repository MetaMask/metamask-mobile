import { QuoteStreamCompleteReason } from '@metamask/bridge-controller';
import { strings } from '../../../../../locales/i18n';
import { navigateToMoneyHomeRoute } from '../../Money/navigation/navigateToMoneyHome';

export const getQuoteStreamReasonString = (
  reason?: QuoteStreamCompleteReason,
  moneyToken?: { symbol?: string; networkName?: string },
): string => {
  switch (reason) {
    case QuoteStreamCompleteReason.RETRY:
      return strings('bridge.quote_stream_complete_retry');
    case QuoteStreamCompleteReason.AMOUNT_TOO_HIGH:
      return strings('bridge.quote_stream_complete_amount_too_high');
    case QuoteStreamCompleteReason.AMOUNT_TOO_LOW:
      return strings('bridge.quote_stream_complete_amount_too_low');
    case QuoteStreamCompleteReason.SLIPPAGE_TOO_HIGH:
      return strings('bridge.quote_stream_complete_slippage_too_high');
    case QuoteStreamCompleteReason.SLIPPAGE_TOO_LOW:
      return strings('bridge.quote_stream_complete_slippage_too_low');
    case QuoteStreamCompleteReason.TOKEN_NOT_SUPPORTED:
      return strings('bridge.quote_stream_complete_token_not_supported');
    case QuoteStreamCompleteReason.RWA_GEO_RESTRICTED:
      return strings('bridge.quote_stream_complete_rwa_geo_restricted');
    case QuoteStreamCompleteReason.RWA_NATIVE_TOKEN_UNSUPPORTED:
      return strings(
        'bridge.quote_stream_complete_rwa_native_token_unsupported',
      );
    case QuoteStreamCompleteReason.RWA_MARKET_UNAVAILABLE:
      return strings('bridge.quote_stream_complete_rwa_market_unavailable');
    case QuoteStreamCompleteReason.MONEY_ACCOUNT_OPERATION:
      return strings('bridge.quote_stream_complete_money_account_operation', {
        symbol: moneyToken?.symbol,
        networkName: moneyToken?.networkName,
      });
    default:
      return strings('bridge.quote_stream_complete_retry');
  }
};

export const getQuoteStreamReasonCtaDetails = (
  reason?: QuoteStreamCompleteReason,
) => {
  if (reason === QuoteStreamCompleteReason.MONEY_ACCOUNT_OPERATION) {
    return {
      actionButtonLabel: strings(
        'bridge.quote_stream_complete_money_account_operation_cta',
      ),
      actionButtonOnPress: (): void => navigateToMoneyHomeRoute(),
    };
  }
  return {};
};
