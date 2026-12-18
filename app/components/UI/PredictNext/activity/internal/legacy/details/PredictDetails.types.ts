import { strings } from '../../../../../../../../locales/i18n';
import type { ActivityListItem } from '../../../../../../../util/activity-adapters';
import { getFormatters } from '../../../../../../hooks/useFormatters';

type PredictActivityType =
  | 'predictionsAddFunds'
  | 'predictionsWithdrawFunds'
  | 'predictionClaimWinnings'
  | 'predictionSettled'
  | 'predictionCashedOut'
  | 'predictionPlaced';

export type PredictActivityListItem = ActivityListItem & {
  type: PredictActivityType;
};

export type PredictSettlementListItem = Extract<
  ActivityListItem,
  { type: 'predictionSettled' }
>;

/** Formats a timestamp as a date in the app language ("Dec 10, 2025"). */
export function formatPredictDate(timestamp: number): string {
  return getFormatters().formatDateTime(timestamp, {
    hour: undefined,
    minute: undefined,
    hour12: undefined,
  });
}

export function getPredictFundsCtaLabel(
  status: ActivityListItem['status'],
  isDeposit: boolean,
): string {
  if (status === 'failed') {
    return strings('predict.transactions.try_again');
  }

  return isDeposit
    ? strings('predict.transactions.fund_again')
    : strings('predict.deposit.withdraw');
}
