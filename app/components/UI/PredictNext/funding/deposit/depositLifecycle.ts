import type {
  PredictDepositOperation,
  PredictDepositStatus,
  PredictFundingPlan,
} from '../../types';

export const isOpenDepositStatus = (status: PredictDepositStatus): boolean =>
  status === 'awaiting_transfer' ||
  status === 'processing' ||
  status === 'under_review';

export const isOpenDeposit = (
  deposit: PredictDepositOperation | null,
): boolean => deposit !== null && isOpenDepositStatus(deposit.status);

export const isOneTimeDepositNotice = (
  deposit: PredictDepositOperation | null,
): deposit is PredictDepositOperation =>
  deposit?.status === 'failed' || deposit?.status === 'cancelled';

/** Only transfer fields belong on the wallet plan. The operation keeps its signature. */
export function getDepositPlan({
  next,
}: PredictDepositOperation): PredictFundingPlan | undefined {
  if (next?.kind !== 'wallet_transfer') {
    return undefined;
  }
  const { chainId, tokenContract, amount, depositAddress, planExpiresAt } =
    next;
  return { chainId, tokenContract, amount, depositAddress, planExpiresAt };
}

export const isResumableDepositPlan = (
  deposit: PredictDepositOperation,
): boolean =>
  deposit.status === 'awaiting_transfer' &&
  deposit.next?.kind === 'wallet_transfer' &&
  deposit.txHash === null &&
  (deposit.actions?.resumable ?? deposit.serverTime === undefined);

export const isPendingDepositAddress = (
  deposit: PredictDepositOperation,
): boolean => {
  if (
    deposit.next?.kind !== 'wait' ||
    (deposit.status !== 'processing' &&
      deposit.status !== 'awaiting_transfer') ||
    deposit.txHash !== null
  ) {
    return false;
  }
  return deposit.next.reason === undefined
    ? deposit.depositAddress === null &&
        (deposit.actions?.resumable ?? deposit.serverTime === undefined)
    : deposit.next.reason === 'address_pending' &&
        deposit.actions?.resumable === true;
};

export const isCancellableDeposit = (
  deposit: PredictDepositOperation,
): boolean => {
  if (deposit.status !== 'awaiting_transfer' || deposit.txHash !== null) {
    return false;
  }
  if (deposit.next?.kind === 'wait' && deposit.next.reason !== undefined) {
    return (
      deposit.next.reason === 'plan_closed' &&
      deposit.actions?.cancellable === true
    );
  }
  return deposit.actions?.cancellable ?? deposit.serverTime === undefined;
};
