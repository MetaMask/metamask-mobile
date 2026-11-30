import { act } from '@testing-library/react-native';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../util/Logger';
import { backgroundState } from '../../../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { BASE_DEPOSIT_NETWORK } from '../config/depositEnvironment';
import type { PredictAmount, PredictHex } from '../types';
import { encodeUsdcTransfer } from './deposit/usdcTransfer';
import { usePredictNextExactOutputPocDeposit } from './usePredictNextExactOutputPocDeposit';

const mockNavigateToConfirmation = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../Views/confirmations/hooks/useConfirmNavigation', () => ({
  useConfirmNavigation: () => ({
    navigateToConfirmation: mockNavigateToConfirmation,
  }),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
    },
    TransactionController: {
      state: { transactions: [] },
      addTransaction: jest.fn(),
    },
    TransactionPayController: {
      setTransactionConfig: jest.fn(),
    },
  },
}));

jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: {
    log: jest.fn(),
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const FUNDING_WALLET: PredictHex = '0x0000000000000000000000000000000000000001';
const TEST_ADDRESS: PredictHex = '0x2222222222222222222222222222222222222222';
const TX_HASH: PredictHex = `0x${'ab'.repeat(32)}`;
const BASE_USDC = BASE_DEPOSIT_NETWORK.usdc.address;

const STATE_WITH_EVM_ACCOUNT = {
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: {
        ...backgroundState.AccountsController,
        internalAccounts: {
          ...backgroundState.AccountsController.internalAccounts,
          selectedAccount: 'evm-account-1',
          accounts: {
            'evm-account-1': {
              id: 'evm-account-1',
              address: FUNDING_WALLET,
              type: 'eip155:eoa' as const,
              options: {},
              methods: [],
              scopes: ['eip155:0' as const],
              metadata: {
                name: 'Account 1',
                keyring: { type: 'HD Key Tree' },
                importTime: 0,
                lastSelected: 0,
              },
            },
          },
        },
      },
    },
  },
};

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('usePredictNextExactOutputPocDeposit', () => {
  const originalTestAddress = process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;
  const devGlobal = globalThis as unknown as Record<
    string,
    boolean | undefined
  >;
  const originalDev = devGlobal.__DEV__;

  beforeEach(() => {
    jest.clearAllMocks();
    devGlobal.__DEV__ = true;
    process.env.METAMASK_ENVIRONMENT = 'dev';
    process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = TEST_ADDRESS;
    Engine.context.TransactionController.state.transactions = [];
    jest
      .mocked(Engine.context.NetworkController.findNetworkClientIdByChainId)
      .mockReturnValue('base-mainnet' as never);
  });

  afterEach(() => {
    if (originalTestAddress === undefined) {
      delete process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
    } else {
      process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = originalTestAddress;
    }
    if (originalEnvironment === undefined) {
      delete process.env.METAMASK_ENVIRONMENT;
    } else {
      process.env.METAMASK_ENVIRONMENT = originalEnvironment;
    }
    devGlobal.__DEV__ = originalDev;
  });

  it('returns false without navigating when MM_PREDICT_DEPOSIT_TEST_ADDRESS is unset', () => {
    delete process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
    const { result } = renderHookWithProvider(
      () => usePredictNextExactOutputPocDeposit(),
      { state: STATE_WITH_EVM_ACCOUNT },
    );

    const launched = result.current.launchExactOutputPocDeposit();

    expect(launched).toBe(false);
    expect(mockNavigateToConfirmation).not.toHaveBeenCalled();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
  });

  it('navigates first, adds a zero-amount Base USDC transfer, sets isTrueExactOutput, and logs decoded transfer on confirm', async () => {
    const order: string[] = [];
    const capturedConfig: { isTrueExactOutput?: boolean } = {};
    mockNavigateToConfirmation.mockImplementation(() => {
      order.push('navigateToConfirmation');
    });
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockImplementation(async (txParams, options) => {
        order.push('addTransaction');
        const initialMeta: TransactionMeta = {
          id: 'tx-poc-1',
          chainId: '0x2105',
          networkClientId: 'base-mainnet',
          status: TransactionStatus.unapproved,
          time: Date.now(),
          type: TransactionType.tokenMethodTransfer,
          requestId: options?.requestId,
          txParams,
        };
        const updatedMeta: TransactionMeta = {
          ...initialMeta,
          status: TransactionStatus.submitted,
          hash: TX_HASH,
          txParams: {
            ...txParams,
            data: encodeUsdcTransfer(TEST_ADDRESS, '10.00' as PredictAmount),
          },
        };
        Engine.context.TransactionController.state.transactions = [updatedMeta];
        return {
          result: Promise.resolve(TX_HASH),
          transactionMeta: initialMeta,
        };
      });
    jest
      .mocked(Engine.context.TransactionPayController.setTransactionConfig)
      .mockImplementation((_id, callback) => {
        order.push('setTransactionConfig');
        callback(capturedConfig);
      });

    const { result } = renderHookWithProvider(
      () => usePredictNextExactOutputPocDeposit({ stack: 'Predict' }),
      { state: STATE_WITH_EVM_ACCOUNT },
    );

    const launched = result.current.launchExactOutputPocDeposit();
    await flushMicrotasks();

    expect(launched).toBe(true);
    expect(order).toStrictEqual([
      'navigateToConfirmation',
      'addTransaction',
      'setTransactionConfig',
    ]);
    expect(mockNavigateToConfirmation).toHaveBeenCalledWith({
      loader: ConfirmationLoader.CustomAmount,
      launchedFrom: ConfirmationLaunchSource.PredictNextDeposit,
      stack: 'Predict',
    });
    expect(
      Engine.context.TransactionController.addTransaction,
    ).toHaveBeenCalledWith(
      {
        from: FUNDING_WALLET,
        to: BASE_USDC,
        data: encodeUsdcTransfer(TEST_ADDRESS, '0' as PredictAmount),
        value: '0x0',
      },
      expect.objectContaining({
        networkClientId: 'base-mainnet',
        origin: ORIGIN_METAMASK,
        isInternal: true,
        type: TransactionType.tokenMethodTransfer,
        requestId: expect.stringMatching(/^predict-next-deposit-poc:/u),
      }),
    );
    expect(
      Engine.context.TransactionPayController.setTransactionConfig,
    ).toHaveBeenCalledWith('tx-poc-1', expect.any(Function));
    expect(capturedConfig.isTrueExactOutput).toBe(true);
    expect(DevLogger.log).toHaveBeenCalledWith(
      'PredictNext: exact-output POC Base mainnet deposit submitted',
      {
        txHash: TX_HASH,
        chainId: BASE_DEPOSIT_NETWORK.chainId,
        depositAddress: TEST_ADDRESS.toLowerCase(),
        baseUnits: '10000000',
      },
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('ignores user rejection without logging an error or navigating back', async () => {
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockResolvedValue({
        result: Promise.reject(providerErrors.userRejectedRequest()),
        transactionMeta: {
          id: 'tx-reject',
          chainId: '0x2105',
          networkClientId: 'base-mainnet',
          status: TransactionStatus.unapproved,
          time: Date.now(),
          txParams: { from: FUNDING_WALLET },
        } as TransactionMeta,
      });

    const { result } = renderHookWithProvider(
      () => usePredictNextExactOutputPocDeposit(),
      { state: STATE_WITH_EVM_ACCOUNT },
    );

    result.current.launchExactOutputPocDeposit();
    await flushMicrotasks();

    expect(Logger.error).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(DevLogger.log).not.toHaveBeenCalled();
  });

  it('navigates back and logs an error when addTransaction throws before confirmation opens', async () => {
    jest
      .mocked(Engine.context.TransactionController.addTransaction)
      .mockRejectedValue(new Error('rpc unavailable'));

    const { result } = renderHookWithProvider(
      () => usePredictNextExactOutputPocDeposit(),
      { state: STATE_WITH_EVM_ACCOUNT },
    );

    result.current.launchExactOutputPocDeposit();
    await flushMicrotasks();

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'PredictNext: exact-output POC addTransaction failed',
    );
  });

  it('logs an error without navigating when Base mainnet client is missing', () => {
    jest
      .mocked(Engine.context.NetworkController.findNetworkClientIdByChainId)
      .mockReturnValue(undefined as never);

    const { result } = renderHookWithProvider(
      () => usePredictNextExactOutputPocDeposit(),
      { state: STATE_WITH_EVM_ACCOUNT },
    );

    const launched = result.current.launchExactOutputPocDeposit();

    expect(launched).toBe(true);
    expect(mockNavigateToConfirmation).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'PredictNext: exact-output POC deposit missing Base network client',
    );
  });
});
