import { TransactionStatus } from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import type { PredictAmount, PredictHex, PredictVenueId } from '../../types';
import {
  createEngineDepositFunding,
  createPayDepositContinueDeps,
  findPayDepositNetworkClientId,
  writePayDepositTransfer,
} from './payDepositEngine';
import {
  makePayDepositTx,
  PAY_TRANSACTION_ID as ID,
} from './payDeposit.testUtils';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: {},
      estimateGasBuffered: jest.fn(),
      updateTransactionMetadata: jest.fn(),
      updateEditableParams: jest.fn(),
    },
    NetworkController: { findNetworkClientIdByChainId: jest.fn() },
  },
  controllerMessenger: { call: jest.fn() },
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  selectInternalAccounts: () => [
    { address: '0x1111111111111111111111111111111111111111' },
  ],
}));
jest.mock('../../../../../selectors/keyringController', () => ({
  selectIsMfaKeyringAddress: (_state: unknown, address: string) =>
    address === '0x2222222222222222222222222222222222222222',
}));

const REQUEST_ID = 'predict-deposit:019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';
const transaction = makePayDepositTx({
  status: TransactionStatus.unapproved,
  gasLimitNoBuffer: '0x5208',
});
const { from, to, data } = transaction.txParams;
const estimate = { gas: '0xfde8', simulationFails: undefined };
const edit = { data, updateType: false };
const VENUE = 'kalshi' as PredictVenueId;
const MFA_ADDRESS: PredictHex = '0x2222222222222222222222222222222222222222';

describe('writePayDepositTransfer', () => {
  const { TransactionController } = Engine.context;
  const estimateMock = jest.mocked(TransactionController.estimateGasBuffered);
  const metadataMock = jest.mocked(
    TransactionController.updateTransactionMetadata,
  );
  const editMock = jest.mocked(TransactionController.updateEditableParams);
  const setTransactions = (transactions: unknown[]) =>
    Object.assign(TransactionController, { state: { transactions } });

  const write = async (canWrite = () => true) =>
    writePayDepositTransfer({
      canWrite,
      transactionId: ID,
      data: data as PredictHex,
      requestId: REQUEST_ID,
    });

  const applyMetadataUpdate = () => {
    const draft = { ...transaction };
    metadataMock.mock.calls[0][0].callback(draft);
    return draft;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setTransactions([transaction]);
  });

  it('tags the request ID, then writes the call data with a fresh gas limit', async () => {
    estimateMock.mockResolvedValue(estimate);

    await write();

    expect(estimateMock).toHaveBeenCalledWith(
      { from, to, data, value: '0x0' },
      undefined,
      'base-sepolia',
    );
    expect(metadataMock.mock.calls[0][0].skipResimulate).toBe(true);
    expect(applyMetadataUpdate()).toMatchObject({
      requestId: REQUEST_ID,
      gasLimitNoBuffer: undefined,
    });
    expect(editMock).toHaveBeenCalledWith(ID, { ...edit, gas: '0xfde8' });
    expect(metadataMock.mock.invocationCallOrder[0]).toBeLessThan(
      editMock.mock.invocationCallOrder[0],
    );
  });

  it('keeps the old gas limit when estimation fails', async () => {
    estimateMock.mockRejectedValue(new Error('execution reverted'));

    await write();

    expect(applyMetadataUpdate().gasLimitNoBuffer).toBe('0x5208');
    expect(editMock).toHaveBeenCalledWith(ID, edit);
  });

  it('does not update the transfer for a quote when the cutoff passes during estimation', async () => {
    let payable = true;
    estimateMock.mockImplementationOnce(async () => {
      payable = false;
      return estimate;
    });

    await expect(write(() => payable)).rejects.toThrow(
      'can no longer be quoted',
    );

    expect(metadataMock).not.toHaveBeenCalled();
    expect(editMock).not.toHaveBeenCalled();
  });

  it('puts the old request ID back when the call data cannot be written', async () => {
    setTransactions([{ ...transaction, requestId: 'predict-deposit:earlier' }]);
    estimateMock.mockResolvedValue(estimate);
    editMock.mockRejectedValueOnce(new Error('not unapproved'));
    const restored = { ...transaction, requestId: REQUEST_ID };

    await expect(write()).rejects.toThrow('not unapproved');

    metadataMock.mock.calls[1][0].callback(restored);
    expect(restored.requestId).toBe('predict-deposit:earlier');
  });

  it('still throws the write error when the old request ID cannot go back', async () => {
    estimateMock.mockResolvedValue(estimate);
    editMock.mockRejectedValueOnce(new Error('not unapproved'));
    metadataMock.mockImplementationOnce(() => transaction);
    metadataMock.mockImplementationOnce(() => {
      throw new Error('gone');
    });

    await expect(write()).rejects.toThrow('not unapproved');
  });

  const approved = { ...transaction, status: TransactionStatus.approved };
  const leaveDuringEstimate = async () => {
    setTransactions([]);
    return estimate;
  };
  it.each`
    title                                  | transactions     | estimateGas
    ${'is gone'}                           | ${[]}            | ${undefined}
    ${'is no longer unapproved'}           | ${[approved]}    | ${undefined}
    ${'leaves while its gas is estimated'} | ${[transaction]} | ${leaveDuringEstimate}
  `(
    'writes nothing when the transaction $title',
    async ({ transactions, estimateGas }) => {
      setTransactions(transactions);
      estimateMock.mockImplementation(estimateGas);

      await expect(write()).rejects.toThrow('no longer pending');
      expect(metadataMock).not.toHaveBeenCalled();
      expect(editMock).not.toHaveBeenCalled();
    },
  );
});

it('signs the deposit request with the Continue press as the user approval', async () => {
  const params = { amount: '25.50' as PredictAmount, clientOperationId: 'id' };

  await createEngineDepositFunding(VENUE).prepareDeposit(params);

  expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
    'PredictFundingService:prepareDeposit',
    'kalshi',
    params,
    { kind: 'user-approved' },
  );
});

it('createPayDepositContinueDeps asks the keyring whether signing requires MFA', () => {
  const { requiresMfa, walletAddresses } = createPayDepositContinueDeps(VENUE);

  expect(walletAddresses).toStrictEqual([from]);
  expect(requiresMfa(MFA_ADDRESS)).toBe(true);
  expect(requiresMfa(from as PredictHex)).toBe(false);
});

it('createPayDepositContinueDeps reads the request ID on the transfer the wallet holds', () => {
  Object.assign(Engine.context.TransactionController, {
    state: { transactions: [transaction] },
  });
  const { getTransferRequestId } = createPayDepositContinueDeps(VENUE);

  expect(getTransferRequestId(ID)).toBe(transaction.requestId);
  expect(getTransferRequestId('tx-unknown')).toBeUndefined();
});

describe('findPayDepositNetworkClientId', () => {
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );

  it('answers the network client for the chain', () => {
    findMock.mockReturnValue('base-sepolia');

    expect(findPayDepositNetworkClientId(84532)).toBe('base-sepolia');
    expect(findMock).toHaveBeenCalledWith('0x14a34');
  });

  it.each([
    ['has none', () => findMock.mockReturnValue('')],
    [
      'throws',
      () =>
        findMock.mockImplementation(() => {
          throw new Error('No network client');
        }),
    ],
  ])('answers nothing when the wallet %s', (_, arrange) => {
    arrange();

    expect(findPayDepositNetworkClientId(84532)).toBeUndefined();
  });
});
