import { TransactionStatus } from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import type { PredictAmount, PredictHex, PredictVenueId } from '../../types';
import {
  createEngineDepositFunding,
  createPayDepositContinueDeps,
  findPayDepositNetworkClientId,
  writePayDepositTransfer,
} from './payDepositEngine';
import { makePayDepositTx, PAY_TRANSACTION_ID as ID } from './testUtils';

const MFA_ADDRESS: PredictHex = '0x2222222222222222222222222222222222222222';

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

describe('writePayDepositTransfer', () => {
  const { TransactionController } = Engine.context;
  const estimateMock = jest.mocked(TransactionController.estimateGasBuffered);
  const metadataMock = jest.mocked(
    TransactionController.updateTransactionMetadata,
  );
  const editMock = jest.mocked(TransactionController.updateEditableParams);

  const write = async () =>
    writePayDepositTransfer({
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
    Object.assign(TransactionController, {
      state: { transactions: [transaction] },
    });
  });

  it('tags the request ID, then writes the call data with a fresh gas limit', async () => {
    estimateMock.mockResolvedValue({
      gas: '0xfde8',
      simulationFails: undefined,
    });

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
    expect(editMock).toHaveBeenCalledWith(ID, {
      data,
      gas: '0xfde8',
      updateType: false,
    });
    expect(metadataMock.mock.invocationCallOrder[0]).toBeLessThan(
      editMock.mock.invocationCallOrder[0],
    );
  });

  it.each([
    [
      'the new call data fails to simulate',
      () =>
        estimateMock.mockResolvedValue({
          gas: '0x1c9c380',
          simulationFails: { reason: 'exceeds balance', debug: {} },
        }),
    ],
    ['estimation throws', () => estimateMock.mockRejectedValue(new Error())],
  ])('keeps the old gas limit when %s', async (_, mockEstimate) => {
    mockEstimate();

    await write();

    expect(applyMetadataUpdate().gasLimitNoBuffer).toBe('0x5208');
    expect(editMock).toHaveBeenCalledWith(ID, { data, updateType: false });
  });

  it('throws when the transaction is no longer pending', async () => {
    Object.assign(TransactionController, { state: { transactions: [] } });

    await expect(write()).rejects.toThrow('no longer pending');
    expect(editMock).not.toHaveBeenCalled();
  });
});

describe('findPayDepositNetworkClientId', () => {
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );

  it.each([
    ['its network client', () => 'base-mainnet', 'base-mainnet'],
    ['nothing when the wallet has none', () => '', undefined],
    [
      'nothing when the lookup throws',
      () => {
        throw new Error('No network client');
      },
      undefined,
    ],
  ])('answers %s for the deposit chain', (_, lookup, expected) => {
    findMock.mockImplementation(lookup);

    expect(findPayDepositNetworkClientId(8453)).toBe(expected);
    expect(findMock).toHaveBeenCalledWith('0x2105');
  });
});

describe('createEngineDepositFunding', () => {
  const callMock = jest.mocked(Engine.controllerMessenger.call);
  const funding = createEngineDepositFunding('kalshi' as PredictVenueId);

  it('signs the deposit request with the Continue press as the user approval', async () => {
    const params = {
      amount: '25.50' as PredictAmount,
      clientOperationId: 'client-operation-1',
    };

    await funding.prepareDeposit(params);

    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:prepareDeposit',
      'kalshi',
      params,
      { kind: 'user-approved' },
    );
  });

  it('reads deposits of its Venue', async () => {
    await funding.getDeposit('operation-1');
    await funding.listOpenDeposits();

    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:getDeposit',
      'kalshi',
      'operation-1',
    );
    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:listOpenDeposits',
      'kalshi',
    );
  });
});

it('createPayDepositContinueDeps reads the wallet and asks the keyring whether signing requires MFA', () => {
  const deps = createPayDepositContinueDeps('kalshi' as PredictVenueId);

  expect(deps.walletAddresses).toStrictEqual([from]);
  expect(deps.requiresMfa(MFA_ADDRESS)).toBe(true);
  expect(deps.requiresMfa(from as PredictHex)).toBe(false);
  expect(deps.writeTransfer).toBe(writePayDepositTransfer);
});
