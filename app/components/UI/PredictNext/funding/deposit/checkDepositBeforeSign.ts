import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { getPayDepositSession } from '../payDeposit/payDepositSessions';
import { isPayDepositTransactionType } from '../payDeposit/payDepositVenues';
import type {
  PredictDepositOperation,
  PredictFundingPlan,
  PredictVenueId,
} from '../../types';
import {
  checkDepositPlan,
  type DepositPlanVerificationDeps,
} from './checkDepositPlan';
import { DepositSigningRefusal, signatureRefusal } from './depositRefusal';
import { readDepositTransferOperationId } from './depositTransferExecutor';
import { paysPlan } from './runDeposit';

interface DepositBeforeSignDeps extends DepositPlanVerificationDeps {
  getDeposit: (
    venueId: PredictVenueId,
    operationId: string,
  ) => Promise<PredictDepositOperation>;
  isCurrentDeposit: (deposit: PredictDepositOperation) => boolean;
  getTransaction: (id: string) => TransactionMeta | undefined;
  getWalletAddresses: () => readonly string[];
  /** Also check after signing, before a hardware signature or external route is published. */
  phase?: 'sign' | 'publish';
}

function paysSignedPlan(
  tx: TransactionMeta,
  plan: PredictFundingPlan,
): boolean {
  const { to, data, value } = tx.txParams;
  const zeroValue = value === undefined || /^0x0+$/iu.test(value);
  return zeroValue && paysPlan({ chainId: Number(tx.chainId), to, data }, plan);
}

/** Re-read and verify a tagged deposit before the controller signs or publishes.
 * This runs after hardware readiness, independently of the confirmation screen.
 * Throwing stops execution; the waiting funding workflow cancels the unpaid deposit.
 */
export async function checkDepositBeforeSign(
  tx: TransactionMeta,
  deps: DepositBeforeSignDeps,
): Promise<void> {
  const operationId = readDepositTransferOperationId(tx.requestId);
  const isPay = isPayDepositTransactionType(tx.type);
  if (!isPay && operationId === undefined) {
    return;
  }
  const session = isPay ? getPayDepositSession(tx.id) : undefined;
  if (
    !operationId ||
    (isPay &&
      (!session?.plan || session.deposit?.operationId !== operationId)) ||
    (!isPay && tx.type !== TransactionType.tokenMethodTransfer)
  ) {
    throw new DepositSigningRefusal('plan_mismatch');
  }
  const deposit = await deps
    .getDeposit(session?.venueId ?? ('kalshi' as PredictVenueId), operationId)
    .catch(() => {
      throw new DepositSigningRefusal('verification_unavailable');
    });
  if (
    deposit.operationId !== operationId ||
    deposit.status !== 'awaiting_transfer'
  ) {
    throw new DepositSigningRefusal('plan_mismatch');
  }
  const check = await checkDepositPlan(
    deposit,
    {
      network: session?.network ?? BASE_DEPOSIT_NETWORK,
      amount: session?.plan?.amount ?? deposit.amount,
      walletAddresses: deps.getWalletAddresses(),
    },
    deps,
  );
  if (!check.ok) {
    throw new DepositSigningRefusal(
      check.reason === 'signature_unverified'
        ? signatureRefusal(check.signatureReason)
        : check.reason === 'expiry'
          ? 'address_expired'
          : 'plan_mismatch',
    );
  }
  const latestTx = deps.getTransaction(tx.id);
  const canExecute =
    latestTx?.status === TransactionStatus.approved ||
    (deps.phase === 'publish' && latestTx?.status === TransactionStatus.signed);
  if (
    !latestTx ||
    !deps.isCurrentDeposit(deposit) ||
    !canExecute ||
    latestTx.requestId !== tx.requestId ||
    latestTx.type !== tx.type ||
    latestTx.txParams.from?.toLowerCase() !== tx.txParams.from?.toLowerCase() ||
    !paysSignedPlan(tx, check.plan) ||
    !paysSignedPlan(latestTx, check.plan) ||
    (isPay &&
      (getPayDepositSession(tx.id) !== session ||
        latestTx.txParams.from?.toLowerCase() !== session?.from.toLowerCase()))
  ) {
    throw new DepositSigningRefusal('plan_mismatch');
  }
}
