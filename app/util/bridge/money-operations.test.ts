import { MoneyAccountAction } from '@metamask/bridge-controller';
import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../core/Engine';
import {
  isBridgeDepositTx,
  isBridgeWithdrawTx,
  isPostWithdrawBridgeTx,
  isPreDepositBridgeTx,
  resolveMoneyAccountOperation,
} from './money-operations';
import type { BridgeToken } from '../../components/UI/Bridge/types';

jest.mock('../../core/Engine', () => ({
  context: {
    BridgeStatusController: {
      state: {
        txHistory: {},
        quoteUpdateStatusStore: {},
      },
    },
  },
}));

const BATCH_ID = '0xbatch';
const TX_ID = 'tx-1';
const APPROVAL_TX_ID = 'approval-1';
const TX_HASH = '0xabc';

const buildTransaction = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta =>
  ({
    id: TX_ID,
    batchId: BATCH_ID,
    ...overrides,
  }) as TransactionMeta;

const buildHistoryItem = (overrides: Record<string, unknown> = {}) => ({
  txMetaId: TX_ID,
  status: { srcChain: { txHash: TX_HASH } },
  ...overrides,
});

const setTxHistory = (txHistory: Record<string, unknown>) => {
  Engine.context.BridgeStatusController.state = { txHistory } as never;
};

describe('money-operations', () => {
  beforeEach(() => {
    setTxHistory({});
  });

  describe('isBridgeDepositTx', () => {
    it('returns true when a history item deposit shares the transaction batch id', () => {
      setTxHistory({
        'bridge-1': { depositTxMeta: { batchId: BATCH_ID } },
      });

      expect(isBridgeDepositTx(buildTransaction())).toBe(true);
    });

    it('returns false when no history item deposit matches the batch id', () => {
      setTxHistory({
        'bridge-1': { depositTxMeta: { batchId: '0xother' } },
      });

      expect(isBridgeDepositTx(buildTransaction())).toBe(false);
    });
  });

  describe('isBridgeWithdrawTx', () => {
    it('returns true when a history item withdraw shares the transaction batch id', () => {
      setTxHistory({
        'bridge-1': { withdrawTxMeta: { batchId: BATCH_ID } },
      });

      expect(isBridgeWithdrawTx(buildTransaction())).toBe(true);
    });

    it('returns false when no history item withdraw matches the batch id', () => {
      setTxHistory({
        'bridge-1': { withdrawTxMeta: { batchId: '0xother' } },
      });

      expect(isBridgeWithdrawTx(buildTransaction())).toBe(false);
    });
  });

  describe('isPreDepositBridgeTx', () => {
    it('returns true when the swap matches a history item with a pending deposit', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          next: [{ operation: MoneyAccountAction.Deposit }],
        }),
      });

      const result = isPreDepositBridgeTx(buildTransaction());

      expect(result).toBe(true);
    });

    it('returns true when the approval matches a history item with a pending deposit', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          txMetaId: 'bridge-tx',
          approvalTxId: APPROVAL_TX_ID,
          next: [{ operation: MoneyAccountAction.Deposit }],
        }),
      });

      const result = isPreDepositBridgeTx(
        buildTransaction({ id: APPROVAL_TX_ID }),
      );

      expect(result).toBe(true);
    });

    it('returns false when the matching history item has no pending deposit', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          next: [{ operation: MoneyAccountAction.Withdraw }],
        }),
      });

      const result = isPreDepositBridgeTx(buildTransaction());

      expect(result).toBe(false);
    });

    it('returns false when a pending deposit exists for a different transaction', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          txMetaId: 'other-tx',
          next: [{ operation: MoneyAccountAction.Deposit }],
        }),
      });

      const result = isPreDepositBridgeTx(buildTransaction());

      expect(result).toBe(false);
    });
  });

  describe('isPostWithdrawBridgeTx', () => {
    it('returns true when the swap matches a history item with a completed withdrawal', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          withdrawTxMeta: { batchId: BATCH_ID },
        }),
      });

      const result = isPostWithdrawBridgeTx(buildTransaction());

      expect(result).toBe(true);
    });

    it('returns true when the approval matches a history item with a completed withdrawal', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          txMetaId: 'bridge-tx',
          approvalTxId: APPROVAL_TX_ID,
          withdrawTxMeta: { batchId: BATCH_ID },
        }),
      });

      const result = isPostWithdrawBridgeTx(
        buildTransaction({ id: APPROVAL_TX_ID }),
      );

      expect(result).toBe(true);
    });

    it('returns false when the matching history item has no withdraw batch id', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          withdrawTxMeta: {},
        }),
      });

      const result = isPostWithdrawBridgeTx(buildTransaction());

      expect(result).toBe(false);
    });

    it('returns false when a completed withdrawal exists for a different transaction', () => {
      setTxHistory({
        'bridge-1': buildHistoryItem({
          txMetaId: 'other-tx',
          withdrawTxMeta: { batchId: BATCH_ID },
        }),
      });

      const result = isPostWithdrawBridgeTx(buildTransaction());

      expect(result).toBe(false);
    });
  });

  describe('resolveMoneyAccountOperation', () => {
    const token = (overrides: Partial<BridgeToken> = {}): BridgeToken => ({
      address: '0x1234567890123456789012345678901234567890',
      symbol: 'TEST',
      decimals: 18,
      chainId: '0x1',
      ...overrides,
    });

    it('returns withdraw when the source token is a money token', () => {
      const operation = resolveMoneyAccountOperation(
        token({ isMoneyToken: true }),
        token(),
      );

      expect(operation).toBe(MoneyAccountAction.Withdraw);
    });

    it('returns deposit when only the dest token is a money token', () => {
      const operation = resolveMoneyAccountOperation(
        token(),
        token({ isMoneyToken: true }),
      );

      expect(operation).toBe(MoneyAccountAction.Deposit);
    });

    it('returns undefined when neither token is a money token', () => {
      const operation = resolveMoneyAccountOperation(token(), token());

      expect(operation).toBeUndefined();
    });
  });
});
