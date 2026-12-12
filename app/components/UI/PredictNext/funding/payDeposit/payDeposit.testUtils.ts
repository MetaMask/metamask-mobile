import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { signTestDeposit } from '../deposit/depositSignature.testUtils';
import { BASE_SEPOLIA_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import awaitingTransfer from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import type {
  PredictDepositOperation,
  PredictFundingPlan,
  PredictVenueId,
} from '../../types';
import {
  DEFAULT_DEPOSIT_SENDER,
  makeDepositTransferTx,
} from '../deposit/testUtils';
import {
  addPayDepositSession,
  updatePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';

export const PAY_TRANSACTION_ID = 'tx-pay-deposit';
/** 25.50 USDC on Base Sepolia, with a plan until fifteen minutes after
 * `PAY_DEPOSIT_NOW`. */
export const PAY_DEPOSIT = signTestDeposit(
  awaitingTransfer as PredictDepositOperation,
);
export const PAY_DEPOSIT_NOW = Date.parse(PAY_DEPOSIT.createdAt);

export const addPayDepositTestSession = (
  overrides: Partial<PayDepositSession> = {},
): void =>
  addPayDepositSession({
    transactionId: PAY_TRANSACTION_ID,
    venueId: 'kalshi' as PredictVenueId,
    from: DEFAULT_DEPOSIT_SENDER,
    network: BASE_SEPOLIA_DEPOSIT_NETWORK,
    networkClientId: 'base-sepolia',
    ...overrides,
  });

/** Leaves the session as Continue does: the deposit it created and its
 * plan. */
export const preparePayDepositTestPlan = (): void => {
  const { kind: _kind, ...plan } = PAY_DEPOSIT.next as PredictFundingPlan & {
    kind: string;
  };
  updatePayDepositSession(PAY_TRANSACTION_ID, {
    deposit: PAY_DEPOSIT,
    ownsDeposit: true,
    plan,
  });
};

/** The deposit screen's transfer once Continue wrote the plan into it. */
export const makePayDepositTx = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta =>
  makeDepositTransferTx(PAY_DEPOSIT, {
    id: PAY_TRANSACTION_ID,
    type: TransactionType.predictKalshiDeposit,
    ...overrides,
  });
