import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import awaitingTransfer from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import type { PredictDepositOperation, PredictFundingPlan } from '../../types';
import { makeDepositTransferTx } from '../deposit/testUtils';
import { updatePayDepositSession } from './payDepositSessions';

export const PAY_TRANSACTION_ID = 'tx-pay-deposit';
/** 25.50 USDC on Base Sepolia, with a plan for fifteen minutes. */
export const PAY_DEPOSIT = awaitingTransfer as PredictDepositOperation;

/** Leaves the session as Continue does: the deposit and its plan. */
export const preparePayDepositTestPlan = (): void => {
  const { kind: _kind, ...plan } = PAY_DEPOSIT.next as PredictFundingPlan & {
    kind: string;
  };
  updatePayDepositSession(PAY_TRANSACTION_ID, { deposit: PAY_DEPOSIT, plan });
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
