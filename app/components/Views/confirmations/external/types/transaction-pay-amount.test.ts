import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { getTransactionPayAmountCalls } from './transaction-pay-amount';
import {
  updateMoneyAccountDepositTokenAmount,
  updateMoneyAccountWithdrawTokenAmount,
} from '../../../../UI/Money/utils/moneyAccountTransactions';
import { preparePredictDepositTransfer } from '../../../../UI/PredictNext';
import { strings } from '../../../../../../locales/i18n';

jest.mock('../../../../UI/Money/utils/moneyAccountTransactions');
jest.mock('../../../../UI/PredictNext', () => ({
  preparePredictDepositTransfer: jest.fn(),
}));

const AMOUNT_MOCK = '1.23';
const OVERRIDE_ADDRESS_MOCK =
  '0x1111111111111111111111111111111111111111' as Hex;

const DEPOSIT_CALLS_MOCK = [
  { nestedTransactionIndex: 0, transactionData: '0xaaaa' as Hex },
];

const WITHDRAW_CALLS_MOCK = [
  { nestedTransactionIndex: 1, transactionData: '0xbbbb' as Hex },
];

function buildTransactionMeta(type: TransactionType): TransactionMeta {
  return { id: 'test-id', type } as TransactionMeta;
}

describe('getTransactionPayAmountCalls', () => {
  const MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE =
    TransactionType.membershipSubscription;
  const updateMoneyAccountDepositTokenAmountMock = jest.mocked(
    updateMoneyAccountDepositTokenAmount,
  );
  const updateMoneyAccountWithdrawTokenAmountMock = jest.mocked(
    updateMoneyAccountWithdrawTokenAmount,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns undefined for transaction types without bespoke amount handling', async () => {
    const result = await getTransactionPayAmountCalls(
      buildTransactionMeta(TransactionType.simpleSend),
      AMOUNT_MOCK,
    );

    expect(result).toBeUndefined();
    expect(updateMoneyAccountDepositTokenAmountMock).not.toHaveBeenCalled();
    expect(updateMoneyAccountWithdrawTokenAmountMock).not.toHaveBeenCalled();
  });

  it('returns no calls for a Lighter withdraw so only the required asset amount is committed', async () => {
    const result = await getTransactionPayAmountCalls(
      {
        id: 'test-id',
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.perpsLighterWithdraw }],
      } as TransactionMeta,
      AMOUNT_MOCK,
    );

    expect(result).toStrictEqual([]);
  });

  describe('money account deposit', () => {
    it.each([
      TransactionType.moneyAccountDeposit,
      MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    ])('returns the calls from the deposit util for %s', async (type) => {
      const transactionMeta = buildTransactionMeta(type);
      updateMoneyAccountDepositTokenAmountMock.mockResolvedValue(
        DEPOSIT_CALLS_MOCK,
      );

      const result = await getTransactionPayAmountCalls(
        transactionMeta,
        AMOUNT_MOCK,
      );

      expect(updateMoneyAccountDepositTokenAmountMock).toHaveBeenCalledWith(
        transactionMeta,
        AMOUNT_MOCK,
      );
      expect(result).toStrictEqual(DEPOSIT_CALLS_MOCK);
    });

    it('returns an empty array when the deposit util produces no calls', async () => {
      const transactionMeta = buildTransactionMeta(
        TransactionType.moneyAccountDeposit,
      );
      updateMoneyAccountDepositTokenAmountMock.mockResolvedValue([]);

      const result = await getTransactionPayAmountCalls(
        transactionMeta,
        AMOUNT_MOCK,
      );

      expect(result).toStrictEqual([]);
    });

    it('prefixes deposit errors', async () => {
      const transactionMeta = buildTransactionMeta(
        TransactionType.moneyAccountDeposit,
      );
      updateMoneyAccountDepositTokenAmountMock.mockRejectedValue(
        new Error('rpc failure'),
      );

      await expect(
        getTransactionPayAmountCalls(transactionMeta, AMOUNT_MOCK),
      ).rejects.toThrow('Money Account Deposit: rpc failure');
    });
  });

  describe('money account withdraw', () => {
    const transactionMeta = buildTransactionMeta(
      TransactionType.moneyAccountWithdraw,
    );

    it('returns the calls from the withdraw util and forwards the account override', async () => {
      updateMoneyAccountWithdrawTokenAmountMock.mockResolvedValue(
        WITHDRAW_CALLS_MOCK,
      );

      const result = await getTransactionPayAmountCalls(
        transactionMeta,
        AMOUNT_MOCK,
        OVERRIDE_ADDRESS_MOCK,
      );

      expect(updateMoneyAccountWithdrawTokenAmountMock).toHaveBeenCalledWith(
        transactionMeta,
        AMOUNT_MOCK,
        OVERRIDE_ADDRESS_MOCK,
      );
      expect(result).toStrictEqual(WITHDRAW_CALLS_MOCK);
    });

    it('prefixes withdraw errors', async () => {
      updateMoneyAccountWithdrawTokenAmountMock.mockRejectedValue(
        new Error('withdraw rpc failure'),
      );

      await expect(
        getTransactionPayAmountCalls(transactionMeta, AMOUNT_MOCK),
      ).rejects.toThrow('Money Account Withdrawal: withdraw rpc failure');
    });
  });

  describe('PredictNext deposit', () => {
    const transactionMeta = buildTransactionMeta(
      TransactionType.predictKalshiDeposit,
    );
    const preparePredictDepositTransferMock = jest.mocked(
      preparePredictDepositTransfer,
    );

    it('prepares the deposit transfer and answers that it wrote it', async () => {
      preparePredictDepositTransferMock.mockResolvedValue({
        superseded: false,
      });

      const result = await getTransactionPayAmountCalls(
        transactionMeta,
        AMOUNT_MOCK,
      );

      expect(preparePredictDepositTransferMock).toHaveBeenCalledWith(
        transactionMeta,
        AMOUNT_MOCK,
      );
      expect(result).toStrictEqual({ kind: 'written' });
    });

    it('answers superseded when a later Continue replaced this one', async () => {
      preparePredictDepositTransferMock.mockResolvedValue({ superseded: true });

      const result = await getTransactionPayAmountCalls(
        transactionMeta,
        AMOUNT_MOCK,
      );

      expect(result).toStrictEqual({ kind: 'superseded' });
    });

    it('passes the deposit error through unprefixed, as the copy to show', async () => {
      preparePredictDepositTransferMock.mockRejectedValue(
        new Error('The minimum deposit is $1.00.'),
      );

      await expect(
        getTransactionPayAmountCalls(transactionMeta, AMOUNT_MOCK),
      ).rejects.toThrow(/^The minimum deposit is \$1\.00\.$/u);
    });

    it('leaves any other token transfer to the generic amount update', async () => {
      const result = await getTransactionPayAmountCalls(
        buildTransactionMeta(TransactionType.tokenMethodTransfer),
        AMOUNT_MOCK,
      );

      expect(preparePredictDepositTransferMock).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
    });

    it('refuses an untracked predictKalshiDeposit with the copy to show, never the generic update', async () => {
      const { preparePredictDepositTransfer: prepareWithoutMock } =
        jest.requireActual<
          typeof import('../../../../UI/PredictNext/funding/payDeposit/predictDepositConfirmation')
        >(
          '../../../../UI/PredictNext/funding/payDeposit/predictDepositConfirmation',
        );
      preparePredictDepositTransferMock.mockImplementation(prepareWithoutMock);

      await expect(
        getTransactionPayAmountCalls(transactionMeta, AMOUNT_MOCK),
      ).rejects.toThrow(strings('predict_next.deposit.failed'));
      expect(preparePredictDepositTransferMock).toHaveBeenCalledWith(
        transactionMeta,
        AMOUNT_MOCK,
      );
    });
  });
});
