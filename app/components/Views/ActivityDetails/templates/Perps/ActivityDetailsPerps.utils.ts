import BigNumber from 'bignumber.js';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';
import { strings } from '../../../../../../locales/i18n';
import { areAddressesEqual } from '../../../../../util/address';
import type {
  ActivityListItem,
  PerpsOrderKind,
} from '../../../../../util/activity-adapters';
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): reuse Perps UI utilities until shared perps utilities are extracted. */
import {
  formatTransactionDate as formatPerpsTransactionDate,
  formatPerpsFiat,
  formatPositiveFiat,
  PRICE_RANGES_UNIVERSAL,
} from '../../../../UI/Perps/utils/formatUtils';
import { getAssetIconUrls as getPerpsAssetIconUrls } from '../../../../UI/Perps/utils/marketUtils';
import type { PerpsTransaction as PerpsTransactionSource } from '../../../../UI/Perps/types/transactionHistory';
/* eslint-enable import-x/no-restricted-paths */

const ERC20_APPROVE_SELECTOR = '0x095ea7b3';

export type PerpsDepositRoute = 'bridged' | 'approve' | 'direct';

export type PerpsTransaction = PerpsTransactionSource;

export type PerpsDepositWithdrawalStatus = NonNullable<
  PerpsTransaction['depositWithdrawal']
>['status'];

type PerpsActivityType =
  | 'perpsAddFunds'
  | 'perpsWithdraw'
  | 'perpsOpenLong'
  | 'perpsCloseLong'
  | 'perpsCloseLongLiquidated'
  | 'perpsCloseLongStopLoss'
  | 'perpsOpenShort'
  | 'perpsCloseShort'
  | 'perpsCloseShortLiquidated'
  | 'perpsCloseShortStopLoss'
  | 'perpsPaidFundingFees'
  | 'perpsReceivedFundingFees'
  | 'perpsCloseShortTakeProfit'
  | 'perpsCloseLongTakeProfit'
  | PerpsOrderKind;

export type PerpsActivityListItem = ActivityListItem & {
  type: PerpsActivityType;
};

export {
  formatPerpsTransactionDate,
  getPerpsAssetIconUrls,
  formatPositiveFiat,
};

export function formatSignedPerpsFiat(
  amount: number | string,
  isPositive: boolean,
): string {
  const absolute = BigNumber(amount).absoluteValue();
  const sign = isPositive ? '+' : '-';

  if (absolute.isEqualTo(0)) {
    return '$0';
  }

  if (absolute.isLessThan(0.01)) {
    return `${sign}$${absolute.toFixed()}`;
  }

  return `${sign}${formatPerpsFiat(absolute.toString())}`;
}

export function getPerpsPositionSize(
  fill: PerpsTransaction['fill'],
): string | undefined {
  if (!fill?.size || !fill.entryPrice) {
    return undefined;
  }

  return formatPositiveFiat(
    BigNumber(fill.size).times(fill.entryPrice).absoluteValue().toString(),
  );
}

export function getPerpsPriceValue(
  price: string | undefined,
): string | undefined {
  return price
    ? formatPerpsFiat(price, { ranges: PRICE_RANGES_UNIVERSAL })
    : undefined;
}

export function shouldShowPerpsPnl(fill: PerpsTransaction['fill']): boolean {
  return Boolean(
    fill && (fill.action === 'Closed' || fill.action === 'Flipped'),
  );
}

export function formatPerpsOrderFee(fee: number): string {
  return formatPerpsFiat(fee, {
    ranges: PRICE_RANGES_UNIVERSAL,
  });
}

export function getPerpsFundsCtaLabel(
  itemStatus: ActivityListItem['status'],
  isDeposit: boolean,
): string {
  if (itemStatus === 'failed') {
    return strings('perps.transactions.try_again');
  }

  return isDeposit
    ? strings('perps.transactions.fund_again')
    : strings('perps.withdrawal.withdraw');
}

export function getPerpsDepositRoute(
  itemChainId: CaipChainId,
  localTx: TransactionMeta | undefined,
): PerpsDepositRoute {
  if (!localTx || toEvmCaipChainId(localTx.chainId) !== itemChainId) {
    return 'bridged';
  }

  const pay = localTx.metamaskPay;
  const hasBridgeFee = Number(pay?.bridgeFeeFiat) > 0;
  const isCrossChainPay = Boolean(
    pay?.chainId && toEvmCaipChainId(pay.chainId) !== itemChainId,
  );
  if (hasBridgeFee || isCrossChainPay) {
    return 'bridged';
  }

  const hasApproveCall =
    localTx.type === TransactionType.tokenMethodApprove ||
    Boolean(
      localTx.txParams?.data?.toLowerCase().startsWith(ERC20_APPROVE_SELECTOR),
    ) ||
    Boolean(
      localTx.nestedTransactions?.some(
        (nested) =>
          nested.type === TransactionType.tokenMethodApprove ||
          Boolean(
            nested.data?.toLowerCase().startsWith(ERC20_APPROVE_SELECTOR),
          ),
      ),
    );
  const targetAssetAddress = localTx.requiredAssets?.[0]?.address;
  const hasCrossTokenPay = Boolean(
    pay?.tokenAddress &&
      targetAssetAddress &&
      !areAddressesEqual(pay.tokenAddress, targetAssetAddress),
  );
  if (hasApproveCall || hasCrossTokenPay) {
    return 'approve';
  }

  return 'direct';
}

export function getPerpsStepLabels(
  type: 'deposit' | 'withdrawal',
  options?: {
    depositRoute?: PerpsDepositRoute;
    destinationNetwork?: string;
  },
): string[] {
  if (type === 'withdrawal') {
    return [
      strings('perps.transactions.steps.initiate_withdrawal'),
      strings('perps.transactions.steps.process_withdrawal'),
      strings('perps.transactions.steps.receive_funds'),
    ];
  }

  const route = options?.depositRoute;
  if (!route) {
    return [
      strings('perps.transactions.steps.approve_funds'),
      strings('perps.transactions.steps.bridge_funds'),
      strings('perps.transactions.steps.receive_usdc'),
      strings('perps.transactions.steps.add_funds'),
    ];
  }
  if (route === 'approve') {
    return [
      strings('perps.transactions.steps.approve_funds'),
      strings('perps.transactions.steps.add_funds'),
    ];
  }
  if (route === 'direct') {
    return [
      strings('perps.transactions.steps.initiate_deposit'),
      strings('perps.transactions.steps.add_funds'),
    ];
  }

  const receiveStep = options?.destinationNetwork
    ? strings('perps.transactions.steps.receive_usdc_on_network', {
        network: options.destinationNetwork,
      })
    : strings('perps.transactions.steps.receive_usdc_generic');

  return [
    strings('perps.transactions.steps.approve_funds'),
    strings('perps.transactions.steps.bridge_funds'),
    receiveStep,
    strings('perps.transactions.steps.add_funds'),
  ];
}

export function getPerpsCompletedStepCount({
  status,
  totalSteps,
}: {
  status: PerpsDepositWithdrawalStatus;
  totalSteps: number;
}) {
  if (status === 'completed') {
    return totalSteps;
  }

  if (status === 'failed' || status === 'bridging') {
    return Math.max(totalSteps - 1, 1);
  }

  return 1;
}
