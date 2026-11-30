import { cloneDeep } from 'lodash';
import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import type { PredictAmount, PredictHex, PredictVenueId } from '../../types';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  createEngineDepositFunding,
  findPayDepositNetworkClientId,
  writePayDepositTransfer,
} from './payDepositEngine';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: { transactions: [] },
      estimateGasBuffered: jest.fn(),
      updateTransactionMetadata: jest.fn(),
      updateEditableParams: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
    },
  },
  controllerMessenger: {
    call: jest.fn(),
  },
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const VENUE_ID = 'kalshi' as PredictVenueId;
const FROM: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const TRANSACTION_ID = 'tx-pay-deposit';
const DATA = encodeUsdcTransfer(
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0',
  '25.50' as PredictAmount,
);
const REQUEST_ID = 'predict-deposit:019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';

const transaction = {
  id: TRANSACTION_ID,
  networkClientId: 'base-mainnet',
  gasLimitNoBuffer: '0x5208',
  txParams: {
    from: FROM,
    to: USDC,
    data: encodeUsdcTransfer(FROM, '0.00' as PredictAmount),
    gas: '0x7530',
  },
} as unknown as TransactionMeta;

const setTransactions = (transactions: TransactionMeta[]) => {
  (
    Engine.context.TransactionController as unknown as {
      state: { transactions: TransactionMeta[] };
    }
  ).state = { transactions };
};

describe('writePayDepositTransfer', () => {
  const estimateGasBufferedMock = jest.mocked(
    Engine.context.TransactionController.estimateGasBuffered,
  );
  const updateTransactionMetadataMock = jest.mocked(
    Engine.context.TransactionController.updateTransactionMetadata,
  );
  const updateEditableParamsMock = jest.mocked(
    Engine.context.TransactionController.updateEditableParams,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    setTransactions([transaction]);
  });

  it('tags the transaction with the deposit request ID, then writes the call data with a fresh gas limit', async () => {
    estimateGasBufferedMock.mockResolvedValue({
      gas: '0xfde8',
      simulationFails: undefined,
    });
    const draft = cloneDeep(transaction);

    await writePayDepositTransfer({
      transactionId: TRANSACTION_ID,
      data: DATA,
      requestId: REQUEST_ID,
    });

    expect(estimateGasBufferedMock).toHaveBeenCalledWith(
      { from: FROM, to: USDC, data: DATA, value: '0x0' },
      undefined,
      'base-mainnet',
    );
    const [{ callback, skipResimulate }] =
      updateTransactionMetadataMock.mock.calls[0];
    callback(draft);
    expect(skipResimulate).toBe(true);
    expect(draft.requestId).toBe(REQUEST_ID);
    expect(draft.gasLimitNoBuffer).toBeUndefined();
    expect(updateEditableParamsMock).toHaveBeenCalledWith(TRANSACTION_ID, {
      data: DATA,
      gas: '0xfde8',
      updateType: false,
    });
    expect(
      updateTransactionMetadataMock.mock.invocationCallOrder[0],
    ).toBeLessThan(updateEditableParamsMock.mock.invocationCallOrder[0]);
  });

  it('keeps the gas limit it had when the new call data cannot be estimated', async () => {
    estimateGasBufferedMock.mockResolvedValue({
      gas: '0x1c9c380',
      simulationFails: {
        reason: 'transfer amount exceeds balance',
        debug: {},
      },
    });
    const draft = cloneDeep(transaction);

    await writePayDepositTransfer({
      transactionId: TRANSACTION_ID,
      data: DATA,
      requestId: REQUEST_ID,
    });

    updateTransactionMetadataMock.mock.calls[0][0].callback(draft);
    expect(draft.gasLimitNoBuffer).toBe('0x5208');
    expect(updateEditableParamsMock).toHaveBeenCalledWith(TRANSACTION_ID, {
      data: DATA,
      updateType: false,
    });
  });

  it('throws when the transaction is no longer pending', async () => {
    setTransactions([]);

    await expect(
      writePayDepositTransfer({
        transactionId: TRANSACTION_ID,
        data: DATA,
        requestId: REQUEST_ID,
      }),
    ).rejects.toThrow('The deposit transfer is no longer pending');

    expect(updateEditableParamsMock).not.toHaveBeenCalled();
  });
});

describe('findPayDepositNetworkClientId', () => {
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );

  it('answers the network client for the deposit chain', () => {
    findMock.mockReturnValue('base-mainnet');

    const result = findPayDepositNetworkClientId(8453);

    expect(findMock).toHaveBeenCalledWith('0x2105');
    expect(result).toBe('base-mainnet');
  });

  it('answers nothing when the wallet has no network for the chain', () => {
    findMock.mockImplementation(() => {
      throw new Error('No network client');
    });

    const result = findPayDepositNetworkClientId(8453);

    expect(result).toBeUndefined();
  });
});

describe('createEngineDepositFunding', () => {
  it('signs the deposit request with the Continue press as the user approval', async () => {
    const callMock = jest.mocked(Engine.controllerMessenger.call);
    const funding = createEngineDepositFunding(VENUE_ID);

    await funding.prepareDeposit({
      amount: '25.50' as PredictAmount,
      clientOperationId: 'client-operation-1',
    });

    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:prepareDeposit',
      'kalshi',
      { amount: '25.50', clientOperationId: 'client-operation-1' },
      { kind: 'user-approved' },
    );
  });
});
