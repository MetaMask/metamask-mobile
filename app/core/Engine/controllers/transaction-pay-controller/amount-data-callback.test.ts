import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { getMoneyAccountDepositAmountData } from '../../../../components/UI/Money/utils/moneyAccountDepositAmountData';
import { getAmountData } from './amount-data-callback';

jest.mock(
  '../../../../components/UI/Money/utils/moneyAccountDepositAmountData',
);

const getMoneyAccountDepositAmountDataMock = jest.mocked(
  getMoneyAccountDepositAmountData,
);

function buildTransaction(
  overrides?: Partial<TransactionMeta>,
): TransactionMeta {
  return {
    id: 'tx-1',
    chainId: '0x8f' as Hex,
    type: TransactionType.batch,
    txParams: { from: '0x1234000000000000000000000000000000000000' },
    nestedTransactions: [
      { type: TransactionType.tokenMethodApprove, data: '0x' },
      { type: TransactionType.moneyAccountDeposit, data: '0x' },
    ],
    ...overrides,
  } as TransactionMeta;
}

describe('getAmountData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['nested moneyAccountDeposit', buildTransaction()],
    [
      'nested membershipSubscription',
      buildTransaction({
        nestedTransactions: [
          { type: TransactionType.tokenMethodApprove, data: '0x' },
          { type: TransactionType.membershipSubscription, data: '0x' },
        ],
      }),
    ],
    [
      'direct moneyAccountDeposit',
      buildTransaction({
        type: TransactionType.moneyAccountDeposit,
        nestedTransactions: undefined,
      }),
    ],
  ])('delegates %s to Money Account amount data', async (_label, tx) => {
    const response = {
      updates: [
        { nestedTransactionIndex: 0, data: '0xaaaa' as Hex },
        { nestedTransactionIndex: 1, data: '0xbbbb' as Hex },
      ],
    };
    getMoneyAccountDepositAmountDataMock.mockResolvedValueOnce(response);

    const request = { amount: '5000000', secondLeg: true, transaction: tx };
    const result = await getAmountData(request);

    expect(getMoneyAccountDepositAmountDataMock).toHaveBeenCalledWith(request);
    expect(result).toStrictEqual(response);
  });

  it('returns empty updates when transaction type is not a Money Account deposit', async () => {
    const result = await getAmountData({
      amount: '5000000',
      transaction: buildTransaction({
        type: TransactionType.simpleSend,
        nestedTransactions: undefined,
      }),
    });

    expect(result).toStrictEqual({ updates: [] });
    expect(getMoneyAccountDepositAmountDataMock).not.toHaveBeenCalled();
  });

  it('prefixes errors thrown by the Money Account handler', async () => {
    getMoneyAccountDepositAmountDataMock.mockRejectedValueOnce(
      new Error('Money Account Deposit: previewDeposit reverted'),
    );

    await expect(
      getAmountData({ amount: '5000000', transaction: buildTransaction() }),
    ).rejects.toThrow(
      'Update Amount Data: Money Account Deposit: previewDeposit reverted',
    );
  });
});
