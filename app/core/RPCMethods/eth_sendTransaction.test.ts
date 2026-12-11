// eslint-disable-next-line import-x/no-nodejs-modules
import { inspect } from 'util';
import type {
  Json,
  JsonRpcParams,
  JsonRpcRequest,
  PendingJsonRpcResponse,
} from '@metamask/utils';
import type {
  TransactionParams,
  TransactionController,
  WalletDevice,
} from '@metamask/transaction-controller';
import eth_sendTransaction from './eth_sendTransaction';
import PPOMUtil from '../../lib/ppom/ppom-util';
import { updateConfirmationMetric } from '../redux/slices/confirmationMetrics';
import { store } from '../../store';

jest.mock('../../core/Engine', () => ({
  context: {
    PreferencesController: {
      state: {
        securityAlertsEnabled: true,
      },
    },
    NetworkController: {
      getNetworkClientById: () => ({
        configuration: {
          chainId: '0x1',
        },
      }),
    },
    AccountsController: {
      state: {
        internalAccounts: { accounts: [] },
      },
      listAccounts: () => [],
    },
  },
}));

jest.mock('../../util/transaction-controller', () => ({
  __esModule: true,
  updateSecurityAlertResponse: jest.fn(),
  updateTransaction: jest.fn(),
}));

const NETWORK_CLIENT_ID_MOCK = 'testNetworkClientId';

/**
 * Construct a `eth_sendTransaction` JSON-RPC request.
 *
 * @param params - The request parameters.
 * @returns The JSON-RPC request.
 */
function constructSendTransactionRequest(
  params: [TransactionParams & JsonRpcParams],
): JsonRpcRequest<[TransactionParams & JsonRpcParams]> & {
  method: 'eth_sendTransaction';
  networkClientId: string;
} {
  return {
    jsonrpc: '2.0',
    id: 1,
    method: 'eth_sendTransaction',
    networkClientId: 'testNetworkClientId',
    params,
  };
}

/**
 * Construct a pending JSON-RPC response.
 *
 * @returns A pending JSON-RPC response.
 */
function constructPendingJsonRpcResponse(): PendingJsonRpcResponse<Json> {
  return {
    jsonrpc: '2.0',
    id: 1,
  };
}

/**
 * Get a mock implementation of `addTransaction`.
 *
 * A return value or some type of error must be provided.
 *
 * @param arguments - Named arguments for this function.
 * @param arguments.addTransactionerror - An error to throw when adding the transaction.
 * @param arguments.expectedOrigin - The origin this is mock is expected to be called with.
 * @param arguments.expectedTransaction - The transaction parameters this is mock is expected to be
 * called with.
 * @param arguments.processTransactionError - An error to throw when the transaction is being
 * processed, after it was successfully added.
 * @param arguments.returnValue - The hash to return once the transaction has succeeded.
 */
function getMockAddTransaction({
  addTransactionError,
  expectedOrigin,
  expectedTransaction,
  processTransactionError,
  returnValue,
}: {
  addTransactionError?: Error;
  expectedOrigin?: Parameters<TransactionController['addTransaction']>[1];
  expectedTransaction?: Parameters<TransactionController['addTransaction']>[0];
  processTransactionError?: Error;
  returnValue?: string;
}) {
  if (addTransactionError && processTransactionError) {
    throw new Error('Only one type of error can be provided');
  } else if ((addTransactionError || processTransactionError) && returnValue) {
    throw new Error('Must provide either an error or a return value, not both');
  } else if (!addTransactionError && !processTransactionError && !returnValue) {
    throw new Error('No return value or error provided');
  }

  return jest.fn().mockImplementation(
    async (
      transaction: TransactionParams,
      {
        origin,
        deviceConfirmedOn,
      }: {
        origin: string;
        deviceConfirmedOn: WalletDevice;
      },
    ) => {
      expect(deviceConfirmedOn).toBe('metamask_mobile');
      if (expectedOrigin) {
        expect(origin).toBe(expectedOrigin.origin);
      }
      if (expectedTransaction) {
        expect(transaction).toBe(expectedTransaction);
      }

      if (addTransactionError) {
        throw addTransactionError;
      } else if (processTransactionError) {
        return {
          result: Promise.reject(processTransactionError),
          transactionMeta: { id: '123' },
        };
      } else {
        return {
          result: Promise.resolve('fake-hash'),
          transactionMeta: { id: '123' },
        };
      }
    },
  );
}

describe('eth_sendTransaction', () => {
  const analytics = { dapp_url: 'example.metamask.io', request_source: 'test' };

  it('sends the transaction and returns the resulting hash', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };
    const expectedResult = 'fake-hash';
    const pendingResult = constructPendingJsonRpcResponse();

    await eth_sendTransaction({
      hostname: 'example.metamask.io',
      req: constructSendTransactionRequest([mockTransactionParameters]),
      res: pendingResult,
      sendTransaction: getMockAddTransaction({
        expectedTransaction: mockTransactionParameters,
        expectedOrigin: {
          origin: 'example.metamask.io',
          networkClientId: NETWORK_CLIENT_ID_MOCK,
        },
        returnValue: expectedResult,
      }),
      validateAccountAndChainId: jest.fn(),
      analytics,
    });

    expect(pendingResult.result).toBe(expectedResult);
  });

  it.each([
    'MetaMask Mobile',
    'Metamask Mobile',
    'METAMASK MOBILE',
    'metamask',
    'MetaMask',
  ])(
    'rejects the internal origin or case variant "%s" as the hostname',
    async (hostname) => {
      const sendTransaction = getMockAddTransaction({
        returnValue: 'fake-hash',
      });

      await expect(
        eth_sendTransaction({
          hostname,
          req: constructSendTransactionRequest([
            { from: '0x0000000000000000000000000000000000000001' },
          ]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction,
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
      ).rejects.toThrow('External transactions cannot use internal origins');
      expect(sendTransaction).not.toHaveBeenCalled();
    },
  );

  const invalidParameters = [null, undefined, '', {}];
  for (const invalidParameter of invalidParameters) {
    it(`throws a JSON-RPC invalid parameters error if given "${inspect(
      invalidParameter,
    )}"`, async () => {
      await expect(
        async () =>
          await eth_sendTransaction({
            hostname: 'example.metamask.io',
            //@ts-expect-error - invalid parameters forced
            req: constructSendTransactionRequest(invalidParameter),
            res: constructPendingJsonRpcResponse(),
            sendTransaction: getMockAddTransaction({
              returnValue: 'fake-hash',
            }),
            validateAccountAndChainId: jest.fn(),
            analytics,
          }),
      ).rejects.toThrow('Invalid parameters: expected an array');
    });
  }

  const invalidTransactionParameters = [null, undefined, '', []];
  for (const invalidTransactionParameter of invalidTransactionParameters) {
    it(`throws a JSON-RPC invalid parameters error if given "${inspect(
      invalidTransactionParameter,
    )}" transaction parameters`, async () => {
      const invalidParameter = [invalidTransactionParameter];

      await expect(
        async () =>
          await eth_sendTransaction({
            hostname: 'example.metamask.io',
            //@ts-expect-error - invalid parameters forced
            req: constructSendTransactionRequest(invalidParameter),
            res: constructPendingJsonRpcResponse(),
            sendTransaction: getMockAddTransaction({
              returnValue: 'fake-hash',
            }),
            validateAccountAndChainId: jest.fn(),
            analytics,
          }),
      ).rejects.toThrow(
        'Invalid parameters: expected the first parameter to be an object',
      );
    });
  }

  it('throws any validation errors', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([mockTransactionParameters]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: getMockAddTransaction({
            returnValue: 'fake-hash',
          }),
          validateAccountAndChainId: jest.fn().mockImplementation(async () => {
            throw new Error('test validation error');
          }),
          analytics,
        }),
    ).rejects.toThrow('test validation error');
  });

  it('throws if the sendTransaction function throws', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([mockTransactionParameters]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: getMockAddTransaction({
            expectedTransaction: mockTransactionParameters,
            expectedOrigin: {
              origin: 'example.metamask.io',
              networkClientId: NETWORK_CLIENT_ID_MOCK,
            },
            addTransactionError: new Error('Failed to add transaction'),
          }),
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
    ).rejects.toThrow('Failed to add transaction');
  });

  it('throws if the transaction fails after approval', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([mockTransactionParameters]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: getMockAddTransaction({
            expectedTransaction: mockTransactionParameters,
            expectedOrigin: {
              origin: 'example.metamask.io',
              networkClientId: NETWORK_CLIENT_ID_MOCK,
            },
            processTransactionError: new Error('User rejected the transaction'),
          }),
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
    ).rejects.toThrow('User rejected the transaction');
  });

  it('should invoke validateRequest method', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };
    const expectedResult = 'fake-hash';
    const pendingResult = constructPendingJsonRpcResponse();
    const spy = jest.spyOn(PPOMUtil, 'validateRequest');

    await eth_sendTransaction({
      hostname: 'example.metamask.io',
      req: constructSendTransactionRequest([mockTransactionParameters]),
      res: pendingResult,
      sendTransaction: getMockAddTransaction({
        expectedTransaction: mockTransactionParameters,
        expectedOrigin: {
          origin: 'example.metamask.io',
          networkClientId: NETWORK_CLIENT_ID_MOCK,
        },
        returnValue: expectedResult,
      }),
      validateAccountAndChainId: jest.fn(),
      analytics: {
        dapp_url: 'example.metamask.io',
        request_source: 'test',
      },
    });

    expect(spy).toBeCalledTimes(1);
  });

  it('throws if transaction params contain an extraneous top-level key', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const maliciousParams = { from: mockAddress, evil: { a: { b: 'nested' } } };

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([maliciousParams]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: getMockAddTransaction({ returnValue: 'fake-hash' }),
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
    ).rejects.toThrow();
  });

  it('throws if transaction params exceed the max serialized size', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const oversizedData = '0x' + 'aa'.repeat(105 * 1024);
    const oversizedParams = { from: mockAddress, data: oversizedData };

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([oversizedParams]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: getMockAddTransaction({ returnValue: 'fake-hash' }),
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
    ).rejects.toThrow('Request too large');
  });

  it('does not call sendTransaction when validateTransactionParams throws', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const maliciousParams = { from: mockAddress, evil: 'injected' };
    const mockSendTransaction = getMockAddTransaction({
      returnValue: 'fake-hash',
    });

    await expect(
      async () =>
        await eth_sendTransaction({
          hostname: 'example.metamask.io',
          req: constructSendTransactionRequest([maliciousParams]),
          res: constructPendingJsonRpcResponse(),
          sendTransaction: mockSendTransaction,
          validateAccountAndChainId: jest.fn(),
          analytics,
        }),
    ).rejects.toThrow();

    expect(mockSendTransaction).not.toHaveBeenCalled();
  });

  it('dispatches updateConfirmationMetric with analytics payload', async () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress };
    const expectedResult = 'fake-hash';
    const pendingResult = constructPendingJsonRpcResponse();

    const dispatchSpy = jest.spyOn(store, 'dispatch');

    await eth_sendTransaction({
      hostname: 'example.metamask.io',
      req: constructSendTransactionRequest([mockTransactionParameters]),
      res: pendingResult,
      sendTransaction: getMockAddTransaction({
        expectedTransaction: mockTransactionParameters,
        expectedOrigin: {
          origin: 'example.metamask.io',
          networkClientId: NETWORK_CLIENT_ID_MOCK,
        },
        returnValue: expectedResult,
      }),
      validateAccountAndChainId: jest.fn(),
      analytics: {
        dapp_url: 'example.metamask.io',
        request_source: 'test',
      },
    });

    const id = '123';
    expect(dispatchSpy).toHaveBeenCalledWith(
      updateConfirmationMetric({
        id,
        params: {
          properties: { ...analytics },
        },
      }),
    );
  });
});
