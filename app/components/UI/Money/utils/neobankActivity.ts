import BigNumber from 'bignumber.js';
import { IconName } from '@metamask/design-system-react-native';
import type { Hex } from '@metamask/utils';
import { strings } from '../../../../../locales/i18n';
import type { NeobankBankTransferActivity } from '../types/moneyActivity';
import type { MoneyTransactionDisplayInfo } from '../hooks/useMoneyTransactionDisplayInfo';
import { moneyFormatUsd } from './moneyFormatFiat';
import {
  isAutorampBelowMinimumStatus,
  isAutorampCompletedStatus,
  isAutorampFailedStatus,
  isAutorampTerminalStatus,
} from '../../../../util/neobank/autorampTransactionStatus';

export function isNeobankTerminalStatus(status: string): boolean {
  return isAutorampTerminalStatus(status);
}

export function isNeobankPendingStatus(status: string): boolean {
  return !isAutorampTerminalStatus(status);
}

export function isNeobankFailedStatus(status: string): boolean {
  return isAutorampFailedStatus(status);
}

export function isNeobankBelowMinimumStatus(status: string): boolean {
  return isAutorampBelowMinimumStatus(status);
}

export function isNeobankCompletedStatus(status: string): boolean {
  return isAutorampCompletedStatus(status);
}

/**
 * Picks the row the details screen renders. A terminal route row (for example
 * a failed deposit from the Money Account API) is never replaced by a live row
 * that is still non-terminal, so polling cannot turn it back into Pending.
 */
export function resolveNeobankDetailsActivity(
  routeActivity: NeobankBankTransferActivity,
  liveActivity: NeobankBankTransferActivity | undefined,
): NeobankBankTransferActivity {
  if (!liveActivity) {
    return routeActivity;
  }
  if (
    isNeobankTerminalStatus(routeActivity.status) &&
    !isNeobankTerminalStatus(liveActivity.status)
  ) {
    return routeActivity;
  }
  return liveActivity;
}

export function isNeobankVisibleActivityStatus(status: string): boolean {
  return !isNeobankCompletedStatus(status);
}

/**
 * Maps a NeoBankService `listAutorampTransactions` row into Money Activity shape.
 */
export function mapAutorampTransactionToNeobankActivity(tx: {
  id: string;
  autorampId: string;
  status: string;
  sourceAmount?: string;
  destinationAmount?: string;
  createdAt?: string;
  transactionHash?: string;
}): NeobankBankTransferActivity {
  const time =
    typeof tx.createdAt === 'string' && !Number.isNaN(Date.parse(tx.createdAt))
      ? Date.parse(tx.createdAt)
      : Date.now();

  const hash =
    typeof tx.transactionHash === 'string' &&
    tx.transactionHash.startsWith('0x')
      ? (tx.transactionHash as Hex)
      : undefined;

  return {
    id: tx.id,
    autorampId: tx.autorampId,
    status: tx.status,
    time,
    sourceAmount: tx.sourceAmount,
    destinationAmount: tx.destinationAmount,
    transactionHash: hash,
  };
}

export function neobankActivityDisplayInfo(
  activity: NeobankBankTransferActivity,
): MoneyTransactionDisplayInfo {
  const failed = isNeobankFailedStatus(activity.status);
  const belowMinimum = isNeobankBelowMinimumStatus(activity.status);
  // NeoBank rows are off-chain only. Even MoonPay `Completed` is still pending
  // from Money's POV until mUSD lands and Accounts API emits bank_transfer.
  // The list amount uses the same fiat line as an on-chain deposit: full
  // opacity, success colour while pending, and a signed zero when failed.
  const destination = new BigNumber(activity.destinationAmount ?? 'NaN');
  let fiatAmount = '';
  if (failed) {
    // Same signed-zero fiat line as a failed on-chain deposit.
    fiatAmount = `+${moneyFormatUsd(new BigNumber(0))}`;
  } else if (destination.isFinite() && destination.isGreaterThan(0)) {
    fiatAmount = `+${moneyFormatUsd(destination.abs())}`;
  }

  let label = strings('money.transaction.depositing');
  if (belowMinimum) {
    label = strings('money.transaction.below_minimum');
  } else if (failed) {
    label = strings('money.transaction.deposit_failed');
  }

  return {
    description: strings('money.transaction.bank_transfer'),
    label,
    primaryAmount: '',
    fiatAmount,
    isIncoming: true,
    icon: IconName.Add,
    status: failed ? 'failed' : 'pending',
  };
}
