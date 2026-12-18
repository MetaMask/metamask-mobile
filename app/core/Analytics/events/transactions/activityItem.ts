import { formatChainIdToDec } from '@metamask/bridge-controller';
import { TransactionStatus } from '@metamask/transaction-controller';
import {
  isCaipAssetType,
  numberToHex,
  parseCaipAssetType,
  parseCaipChainId,
  type CaipChainId,
} from '@metamask/utils';
import {
  PERPS_TRADE_KINDS,
  isPerpsActivityKind,
  isPerpsOrderKind,
  type ActivityKind,
  type ActivityListItem,
  type Status,
} from '../../../../util/activity-adapters';
import { MonetizedPrimitive } from '../../MetaMetrics.types';
import type { TransactionDetailLocation } from './constants';
import type { ActivityDetailsOpenedProperties } from './properties';

// Values the legacy rows already sent, so old and new rows group together.
// Kinds not listed fall back to snake_case.
const TRANSACTION_TYPE_BY_KIND: Partial<Record<ActivityKind, string>> = {
  send: 'simple_send',
  receive: 'incoming',
  approveSpendingCap: 'token_method_approve',
  revokeSpendingCap: 'token_method_approve',
  increaseSpendingCap: 'token_method_increase_allowance',
  contractDeployment: 'deploy_contract',
  stake: 'staking_deposit',
  unstake: 'staking_unstake',
  claim: 'staking_claim',
  buy: 'ramp_buy',
  sell: 'ramp_sell',
  perpsAddFunds: 'perps_deposit',
  perpsWithdraw: 'perps_withdrawal',
  perpsPaidFundingFees: 'perps_funding',
  perpsReceivedFundingFees: 'perps_funding',
  predictionPlaced: 'predict_buy',
  predictionCashedOut: 'predict_sell',
  predictionClaimWinnings: 'predict_claim',
  predictionsAddFunds: 'predict_deposit',
  predictionsWithdrawFunds: 'predict_withdraw',
};

const PERPS_TRADE_KIND_SET: ReadonlySet<ActivityKind> = new Set(
  PERPS_TRADE_KINDS,
);

const TRANSACTION_STATUS_BY_STATUS: Record<Status, TransactionStatus> = {
  pending: TransactionStatus.submitted,
  success: TransactionStatus.confirmed,
  failed: TransactionStatus.failed,
  cancelled: TransactionStatus.dropped,
};

const toSnakeCase = (value: string) =>
  value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

function getTransactionType(kind: ActivityKind): string {
  const mapped = TRANSACTION_TYPE_BY_KIND[kind];
  if (mapped) {
    return mapped;
  }
  if (isPerpsOrderKind(kind)) {
    return 'perps_order';
  }
  if (PERPS_TRADE_KIND_SET.has(kind)) {
    return 'perps_trade';
  }
  return toSnakeCase(kind);
}

function getMonetizedPrimitive(
  kind: ActivityKind,
): MonetizedPrimitive | undefined {
  if (kind === 'swap' || kind === 'bridge') {
    return MonetizedPrimitive.Swaps;
  }
  if (isPerpsActivityKind(kind)) {
    return MonetizedPrimitive.Perps;
  }
  if (kind.startsWith('prediction')) {
    return MonetizedPrimitive.Predict;
  }
  if (
    kind === 'buy' ||
    kind === 'sell' ||
    kind === 'rampBuy' ||
    kind === 'rampSell'
  ) {
    return MonetizedPrimitive.Ramps;
  }
  return undefined;
}

function getMoneyMovementType(
  item: ActivityListItem,
  moneyAccountAddresses: readonly string[],
): 'money_account_deposit' | 'money_account_withdraw' | undefined {
  if (item.type === 'send') {
    return moneyAccountAddresses.includes(item.data.to.toLowerCase())
      ? 'money_account_deposit'
      : undefined;
  }
  if (item.type === 'receive') {
    return moneyAccountAddresses.includes(item.data.from.toLowerCase())
      ? 'money_account_withdraw'
      : undefined;
  }
  return undefined;
}

function isEvmChain(chainId: CaipChainId): boolean {
  return parseCaipChainId(chainId).namespace === 'eip155';
}

// Each format matches what that row's legacy surface sent.
function getChainIdProperties(item: ActivityListItem): {
  chain_id_source: string;
  chain_id_destination: string;
} {
  const destination = getDestinationChainId(item);
  if (!isEvmChain(item.chainId)) {
    return { chain_id_source: item.chainId, chain_id_destination: destination };
  }
  if (isPerpsActivityKind(item.type)) {
    const hexChainId = numberToHex(
      Number(parseCaipChainId(item.chainId).reference),
    );
    return { chain_id_source: hexChainId, chain_id_destination: hexChainId };
  }
  return {
    chain_id_source: parseCaipChainId(item.chainId).reference,
    chain_id_destination: String(formatChainIdToDec(destination)),
  };
}

function getDestinationChainId(item: ActivityListItem): CaipChainId {
  if (item.type !== 'bridge') {
    return item.chainId;
  }
  const assetId = item.data.destinationToken?.assetId;
  return assetId && isCaipAssetType(assetId)
    ? parseCaipAssetType(assetId).chainId
    : item.chainId;
}

/**
 * Builds `Activity Details Opened` properties for a redesigned activity row.
 *
 * @param item - The tapped row.
 * @param location - Surface the row was tapped on.
 * @param moneyAccountAddresses - Lowercased Money account addresses. Money
 * deposits and withdrawals render as plain sends and receives, so the row's
 * counterparty is the only way to tell them apart.
 * @returns The event properties.
 */
export function getActivityDetailsOpenedProperties(
  item: ActivityListItem,
  location: TransactionDetailLocation,
  moneyAccountAddresses: readonly string[] = [],
): ActivityDetailsOpenedProperties {
  const moneyMovementType = getMoneyMovementType(item, moneyAccountAddresses);
  const monetizedPrimitive = moneyMovementType
    ? MonetizedPrimitive.MoneyAccount
    : getMonetizedPrimitive(item.type);

  const isNonEvmTransfer =
    !isEvmChain(item.chainId) &&
    (item.type === 'send' || item.type === 'receive');
  return {
    transaction_type:
      moneyMovementType ??
      (isNonEvmTransfer ? item.type : getTransactionType(item.type)),
    transaction_status: TRANSACTION_STATUS_BY_STATUS[item.status],
    location,
    ...getChainIdProperties(item),
    ...(monetizedPrimitive && { monetized_primitive: monetizedPrimitive }),
  };
}
