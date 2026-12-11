import { MoneyAccountAction } from '@metamask/bridge-controller';
import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../core/Engine';
import {
  hasPendingDepositTx,
  hasPendingSwapTx,
  isBridgeDepositTx,
  isBridgeWithdrawTx,
  resolveLocalBridgeHistoryItem,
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

  describe('resolveLocalBridgeHistoryItem', () => {
    it('returns the deposit history item when the deposit batch id matches', () => {
      const historyItem = buildHistoryItem({
        depositTxMeta: { batchId: BATCH_ID },
      });
      setTxHistory({ 'bridge-1': historyItem });

      expect(resolveLocalBridgeHistoryItem(buildTransaction())).toEqual(
        historyItem,
      );
    });

    it('returns the swap history item when the tx id matches and there is no deposit', () => {
      const historyItem = buildHistoryItem();
      setTxHistory({ 'bridge-1': historyItem });

      expect(resolveLocalBridgeHistoryItem(buildTransaction())).toEqual(
        historyItem,
      );
    });

    it('returns the approval history item when the approval tx id matches', () => {
      const historyItem = {
        txMetaId: 'other-tx',
        approvalTxId: APPROVAL_TX_ID,
        status: { srcChain: { txHash: '0xdifferent' } },
      };
      setTxHistory({ 'other-key': historyItem });

      expect(
        resolveLocalBridgeHistoryItem(
          buildTransaction({ id: APPROVAL_TX_ID, hash: '0xnomatch' }),
        ),
      ).toEqual(historyItem);
    });

    it('returns the withdraw history item when only the withdraw batch id matches', () => {
      const historyItem = {
        txMetaId: 'other-tx',
        withdrawTxMeta: { batchId: BATCH_ID },
        status: { srcChain: { txHash: '0xdifferent' } },
      };
      setTxHistory({ 'other-key': historyItem });

      expect(
        resolveLocalBridgeHistoryItem(buildTransaction({ hash: '0xnomatch' })),
      ).toEqual(historyItem);
    });

    it('returns undefined when no history item matches', () => {
      expect(resolveLocalBridgeHistoryItem(buildTransaction())).toBeUndefined();
    });

    it('returns undefined when bridge history is missing from the engine', () => {
      const engine = Engine as {
        context: typeof Engine.context | undefined;
      };
      const saved = engine.context;

      engine.context = undefined;
      expect(isBridgeDepositTx(buildTransaction())).toBe(false);

      engine.context = { BridgeStatusController: undefined } as never;
      expect(isBridgeWithdrawTx(buildTransaction())).toBe(false);

      engine.context = {
        BridgeStatusController: { state: undefined },
      } as never;
      expect(resolveLocalBridgeHistoryItem(buildTransaction())).toBeUndefined();

      engine.context = {
        BridgeStatusController: { state: {} },
      } as never;
      expect(resolveLocalBridgeHistoryItem(buildTransaction())).toBeUndefined();

      engine.context = saved;
    });
  });

  describe('hasPendingDepositTx', () => {
    it('returns true when depositTxMeta is set', () => {
      const depositTxMeta = { batchId: BATCH_ID };

      expect(
        hasPendingDepositTx(buildHistoryItem({ depositTxMeta }) as never),
      ).toBe(true);
    });

    it('returns true when a later segment deposits into Money', () => {
      expect(
        hasPendingDepositTx(
          buildHistoryItem({
            next: [{ operation: MoneyAccountAction.Deposit }],
          }) as never,
        ),
      ).toBe(true);
    });

    it('returns false when later segments are not a Money deposit', () => {
      expect(
        hasPendingDepositTx(
          buildHistoryItem({
            next: [{ operation: MoneyAccountAction.Withdraw }],
          }) as never,
        ),
      ).toBe(false);
    });

    it('returns false when there is no deposit and no next segment', () => {
      expect(hasPendingDepositTx(buildHistoryItem() as never)).toBe(false);
    });
  });

  describe('hasPendingSwapTx', () => {
    it('returns true when withdrawTxMeta is set', () => {
      const withdrawTxMeta = { batchId: BATCH_ID };

      expect(
        hasPendingSwapTx(buildHistoryItem({ withdrawTxMeta }) as never),
      ).toBe(true);
    });

    it('returns true when a later segment is a swap', () => {
      expect(
        hasPendingSwapTx(
          buildHistoryItem({ next: [{ operation: 'swap' }] }) as never,
        ),
      ).toBe(true);
    });

    it('returns false when later segments are not a swap', () => {
      expect(
        hasPendingSwapTx(
          buildHistoryItem({
            next: [{ operation: MoneyAccountAction.Deposit }],
          }) as never,
        ),
      ).toBe(false);
    });

    it('returns false when there is no withdraw and no next segment', () => {
      expect(hasPendingSwapTx(buildHistoryItem() as never)).toBe(false);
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

    it('returns undefined when both tokens are missing', () => {
      expect(resolveMoneyAccountOperation()).toBeUndefined();
    });

    it('returns deposit when only the dest token is present and it is a money token', () => {
      expect(
        resolveMoneyAccountOperation(undefined, token({ isMoneyToken: true })),
      ).toBe(MoneyAccountAction.Deposit);
    });

    it('returns withdraw when the source token is a money token and dest is missing', () => {
      expect(resolveMoneyAccountOperation(token({ isMoneyToken: true }))).toBe(
        MoneyAccountAction.Withdraw,
      );
    });
  });
});
