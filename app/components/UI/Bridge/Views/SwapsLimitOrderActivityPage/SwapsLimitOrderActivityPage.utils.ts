import { TextColor } from '@metamask/design-system-react-native';
import { is } from '@metamask/superstruct';
import { BigNumber } from 'bignumber.js';
import { strings } from '../../../../../../locales/i18n';
import {
  LimitOrderFeeSchema,
  type CreatedLimitOrderTransaction,
  type LimitOrderFee,
} from '../../api/limitOrders/create/schema';
import {
  LimitOrderState,
  type LimitOrder,
} from '../../api/limitOrders/getLimitOrders/types';
import { formatLimitOrderDate } from '../../utils/limitOrders/formatLimitOrderDate';

/**
 * Status the API reports for the fill attempt that filled the order.
 */
const EXECUTED_TRANSACTION_STATUS = 'executed';

export interface LimitOrderActivityStatus {
  label: string;
  color: TextColor;
}

/**
 * Resolves the page title, which reads as the outcome of the order, e.g.
 * "Swapped ETH to USDC" or "ETH to USDC expired".
 */
export function getLimitOrderActivityTitle(
  state: LimitOrder['state'],
  source: string,
  dest: string,
): string {
  switch (state) {
    case LimitOrderState.Filled:
      return strings('bridge.limit.activity_title_filled', { source, dest });
    case LimitOrderState.Expired:
      return strings('bridge.limit.activity_title_expired', { source, dest });
    case LimitOrderState.Cancelled:
      return strings('bridge.limit.activity_title_canceled', { source, dest });
    case LimitOrderState.Failed:
      return strings('bridge.limit.activity_title_failed', { source, dest });
    default:
      return strings('bridge.limit.pair', { source, dest });
  }
}

/**
 * Resolves the status row label and color for the order's state.
 */
export function getLimitOrderActivityStatus(
  order: LimitOrder,
): LimitOrderActivityStatus {
  switch (order.state) {
    case LimitOrderState.Filled:
      return {
        label: strings('bridge.limit.filled'),
        color: TextColor.SuccessDefault,
      };
    case LimitOrderState.Expired:
      return {
        label: strings('bridge.limit.expired_at_status', {
          date: formatLimitOrderDate(
            order.timingData.closedAt ?? order.timingData.expiresAt,
          ),
        }),
        color: TextColor.TextAlternative,
      };
    case LimitOrderState.Cancelled:
      return {
        label: strings('bridge.limit.canceled'),
        color: TextColor.ErrorDefault,
      };
    case LimitOrderState.Failed:
      return {
        label: strings('bridge.limit.failed'),
        color: TextColor.ErrorDefault,
      };
    default:
      // The history tab only lists orders that have closed, but an order
      // still in flight reads as such rather than as a made-up outcome.
      return {
        label: strings('bridge.limit.in_progress'),
        color: TextColor.WarningDefault,
      };
  }
}

/**
 * Picks the fill attempt the page links to: the one that filled the order,
 * or else the latest attempt that reached the chain, e.g. a reverted one.
 *
 * @param transactions - The order's fill attempts.
 * @returns The transaction, or `undefined` when none carries a hash.
 */
export function getLimitOrderActivityTransaction(
  transactions: CreatedLimitOrderTransaction[] | undefined,
): CreatedLimitOrderTransaction | undefined {
  const onChainTransactions = (transactions ?? []).filter(
    (transaction) => transaction.txHash,
  );

  return (
    onChainTransactions.find(
      (transaction) => transaction.status === EXECUTED_TRANSACTION_STATUS,
    ) ??
    [...onChainTransactions].sort(
      (a, b) =>
        Date.parse(b.timingData.createdAt) - Date.parse(a.timingData.createdAt),
    )[0]
  );
}

/**
 * Picks the network fee a fill paid. A relayer submits the fill, so its gas is
 * the `txFee` taken from the swap.
 *
 * @param transaction - The fill.
 * @returns The fee, or `undefined` when the fill reports none.
 */
export function getLimitOrderActivityNetworkFee(
  transaction: CreatedLimitOrderTransaction | undefined,
): LimitOrderFee | undefined {
  const fee = transaction?.feeData?.txFee;

  return is(fee, LimitOrderFeeSchema) && new BigNumber(fee.amount).gt(0)
    ? fee
    : undefined;
}

/**
 * Values a token amount in fiat, at the given rate.
 *
 * @param amount - The amount, in minimal units.
 * @param decimals - The token's decimals.
 * @param tokenFiatRate - The fiat value of one token.
 * @returns The value, or `undefined` when there is no rate.
 */
export function getLimitOrderActivityFiatValue(
  amount: string,
  decimals: number,
  tokenFiatRate: number | undefined,
): number | undefined {
  const value = new BigNumber(amount)
    .shiftedBy(-decimals)
    .multipliedBy(tokenFiatRate ?? NaN);

  return value.isFinite() ? value.toNumber() : undefined;
}
