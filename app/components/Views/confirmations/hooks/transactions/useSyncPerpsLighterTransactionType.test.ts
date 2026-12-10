import React from 'react';
import {
  InitializationState,
  PERPS_ERROR_CODES,
} from '@metamask/perps-controller';
import { LIGHTER_BRIDGE_CONFIG } from '@metamask/perps-controller/constants/lighterConfig';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { merge } from 'lodash';

import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import renderWithProvider, {
  renderHookWithProvider,
} from '../../../../../util/test/renderWithProvider';
import {
  addTransaction,
  addTransactionBatch,
} from '../../../../../util/transaction-controller';
import { generateTransferData } from '../../../../../util/transactions';
import { parseStandardTokenTransactionData } from '../../utils/transaction';
import { AlertKeys } from '../../constants/alerts';
import { Severity } from '../../types/alerts';
import { useLighterAccountLookupAlert } from '../alerts/useLighterAccountLookupAlert';
import { useLighterAccountState } from '../pay/useLighterAccountState';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';
import {
  useLighterAccountLookupState,
  useSyncPerpsLighterTransactionType,
} from './useSyncPerpsLighterTransactionType';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    ApprovalController: {
      rejectRequest: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
    },
    TransactionPayController: {
      state: { transactionData: {} },
    },
  },
  controllerMessenger: {
    call: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
  state: {},
}));

jest.mock('../../../../../util/transaction-controller', () => ({
  addTransaction: jest.fn(),
  addTransactionBatch: jest.fn(),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('./useTransactionMetadataRequest', () => ({
  useTransactionMetadataRequest: jest.fn(),
}));

const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);
const mockAddTransaction = jest.mocked(addTransaction);
const mockControllerCall = jest.mocked(Engine.controllerMessenger.call);
const mockRejectRequest = jest.mocked(
  Engine.context.ApprovalController.rejectRequest,
);
const mockFindNetworkClientId = jest.mocked(
  Engine.context.NetworkController.findNetworkClientIdByChainId,
);

const USER = '0x1111111111111111111111111111111111111111';
const OTHER_USER = '0x2222222222222222222222222222222222222222';
const SELECTED_ACCOUNT_ID = 'account-1';
const HYPERLIQUID_BRIDGE = '0x2df1c51e09aecf9cacb7bc98cb1742757f163df7';
const ARBITRUM_USDC = '0xaf88d065e77c8cc2239327c5edb3a432268e5831';
const { bridgeContract, usdcContract } = LIGHTER_BRIDGE_CONFIG.mainnet;

const transferData = (amount: number) =>
  generateTransferData('transfer', {
    toAddress: HYPERLIQUID_BRIDGE,
    amount: amount.toString(16),
  });

const hyperliquidDeposit = {
  id: 'tx-1',
  chainId: '0xa4b1',
  networkClientId: 'arbitrum',
  origin: 'metamask',
  txParams: {
    from: USER,
    to: ARBITRUM_USDC,
    data: transferData(2_000_000),
    value: '0x0',
    gas: '0x30d40',
  },
  type: TransactionType.perpsDeposit,
  nestedTransactions: [
    { data: transferData(2_000_000), to: ARBITRUM_USDC, value: '0x0' },
  ],
  requiredAssets: [{ address: ARBITRUM_USDC, amount: '0x1e8480' }],
};

interface Selection {
  destination: 'hyperliquid' | 'lighter';
  source: 'hyperliquid' | 'lighter';
}

function setEnteredAmount(transactionId: string, amountRaw: string): void {
  Engine.context.TransactionPayController.state.transactionData = {
    [transactionId]: {
      isLoading: false,
      tokens: [{ amountHuman: '0', amountRaw }],
    },
  } as never;
}

function createState({
  initializationState = InitializationState.Initialized,
  selectedAddress = USER,
}: {
  initializationState?: InitializationState;
  selectedAddress?: string;
} = {}) {
  return merge(
    {},
    { engine: { backgroundState } },
    {
      engine: {
        backgroundState: {
          AccountsController: {
            internalAccounts: {
              accounts: {
                [SELECTED_ACCOUNT_ID]: {
                  address: selectedAddress,
                  id: SELECTED_ACCOUNT_ID,
                },
              },
              selectedAccount: SELECTED_ACCOUNT_ID,
            },
          },
          PerpsController: {
            initializationState,
          },
        },
      },
    },
  );
}

function renderSync(
  initialProps: Selection,
  {
    initializationState = InitializationState.Initialized,
    selectedAddress = USER,
  }: {
    initializationState?: InitializationState;
    selectedAddress?: string;
  } = {},
) {
  let currentProps = initialProps;
  const view = renderHookWithProvider(
    () => useSyncPerpsLighterTransactionType(currentProps),
    {
      state: createState({ initializationState, selectedAddress }),
    },
  );

  return {
    ...view,
    rerender: (nextProps: Selection) => {
      currentProps = nextProps;
      view.rerender(undefined);
    },
  };
}

describe('useSyncPerpsLighterTransactionType', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockFindNetworkClientId.mockReturnValue('mainnet');
    mockAddTransaction.mockResolvedValue({} as never);
    setEnteredAmount('tx-1', '2000000');
    mockControllerCall.mockResolvedValue({ registered: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates a mainnet Lighter deposit and rejects the Hyperliquid one when the address has no Lighter account', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    const [params, options] = mockAddTransaction.mock.calls[0];
    expect(mockAddTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      mockRejectRequest.mock.invocationCallOrder[0],
    );
    expect(params.from).toBe(USER);
    expect(params.to).toBe(USER);
    expect(options).toStrictEqual(
      expect.objectContaining({
        isInternal: true,
        networkClientId: 'mainnet',
        origin: 'metamask',
        requireApproval: true,
        type: TransactionType.perpsLighterDeposit,
      }),
    );
    expect(options.nestedTransactions).toHaveLength(2);
    expect(options.nestedTransactions?.[0].to).toBe(usdcContract);
    expect(options.nestedTransactions?.[1].to).toBe(bridgeContract);
    expect(options.nestedTransactions?.[1].data?.startsWith('0x8a857083')).toBe(
      true,
    );
    expect(options.requiredAssets?.[0]).toStrictEqual(
      expect.objectContaining({
        address: usdcContract,
        amount: '0x1e8480',
        standard: 'erc20',
      }),
    );
  });

  it('creates a Lighter deposit without calldata and declares the Lighter target asset when the address already has a Lighter account', async () => {
    mockControllerCall.mockResolvedValue({
      accountIndex: 7,
      registered: true,
    });
    mockAddTransaction.mockResolvedValue({
      transactionMeta: { id: 'tx-2' },
    } as never);
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    const [params, options] = mockAddTransaction.mock.calls[0];
    expect(params).toStrictEqual({ from: USER, to: USER, value: '0x0' });
    expect(options.nestedTransactions).toBeUndefined();
    expect(options).toStrictEqual(
      expect.objectContaining({
        networkClientId: 'mainnet',
        requireApproval: true,
        type: TransactionType.perpsLighterDeposit,
      }),
    );
    expect(options.requiredAssets?.[0]).toStrictEqual(
      expect.objectContaining({
        address: usdcContract,
        amount: '0x1e8480',
        assetId: 'lighter:mainnet/perps:usdc',
        standard: 'erc20',
      }),
    );

    expect(mockAddTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      mockRejectRequest.mock.invocationCallOrder[0],
    );
  });

  it('logs whether the address has a Lighter account', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(Logger.log).toHaveBeenCalledWith('Lighter account lookup', {
        address: USER,
        exists: false,
      });
    });
  });

  it('recreates the Hyperliquid deposit with the amount committed on Lighter', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledTimes(1);
    });

    setEnteredAmount('tx-2', '80000000');
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      id: 'tx-2',
      chainId: '0x1',
      networkClientId: 'mainnet',
      type: TransactionType.perpsLighterDeposit,
    } as never);

    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-2', expect.anything());
    });

    const [params, options] = mockAddTransaction.mock.calls[1];
    const decoded = parseStandardTokenTransactionData(params.data);
    expect(options.type).toBe(TransactionType.perpsDeposit);
    expect(options.networkClientId).toBe('arbitrum');
    expect(options.origin).toBe('metamask');
    expect(params.to).toBe(ARBITRUM_USDC);
    expect(params.gas).toBe('0x30d40');
    expect(decoded?.args?._to.toLowerCase()).toBe(HYPERLIQUID_BRIDGE);
    expect(decoded?.args?._value.toString()).toBe('80000000');
    expect(options.nestedTransactions?.[0].data).toBe(params.data);
    expect(options.requiredAssets).toStrictEqual([
      { address: ARBITRUM_USDC, amount: '0x4c4b400' },
    ]);
  });

  it('logs when there is no Hyperliquid confirmation to restore', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsLighterDeposit,
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'hyperliquid' });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No Hyperliquid confirmation to restore',
        }),
        'Failed to recreate the Perps transaction',
      );
    });
    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('leaves the confirmation unchanged when it already has the selected type', () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'hyperliquid', source: 'hyperliquid' });

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockControllerCall).not.toHaveBeenCalled();
  });

  it('leaves the confirmation unchanged when no transaction is open', () => {
    mockUseTransactionMetadataRequest.mockReturnValue(undefined);

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockControllerCall).not.toHaveBeenCalled();
  });

  it('does not look the account up again for the same address', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    const props: Selection = {
      destination: 'hyperliquid',
      source: 'lighter',
    };
    const { rerender } = renderSync(props);

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
    });

    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );
    rerender(props);

    expect(mockControllerCall).toHaveBeenCalledTimes(1);
  });

  it('logs a lookup failure for a Lighter withdraw', async () => {
    mockControllerCall.mockRejectedValue(new Error('network down'));
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'network down' }),
        'Failed to look up the Lighter account',
      );
    });
  });

  it('recreates a withdraw as a Lighter withdraw on the same chain and calls', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    const [params, options] = mockAddTransaction.mock.calls[0];
    expect(params).toStrictEqual(hyperliquidDeposit.txParams);
    expect(options).toStrictEqual({
      nestedTransactions: hyperliquidDeposit.nestedTransactions,
      networkClientId: 'arbitrum',
      origin: 'metamask',
      requireApproval: true,
      requiredAssets: [
        {
          address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
          amount: '0x1e8480',
          assetId: 'lighter:mainnet/perps:usdc',
          standard: 'erc20',
        },
      ],
      skipInitialGasEstimate: true,
      type: TransactionType.perpsLighterWithdraw,
    });
  });

  it('recreates a withdraw batch as a Lighter withdraw batch', async () => {
    // Like the real controller, the batch promise stays pending until approval.
    jest.mocked(addTransactionBatch).mockImplementation(async () => {
      const [, handler] = jest.mocked(Engine.controllerMessenger.subscribe).mock
        .calls[0] as unknown as [string, (meta: TransactionMeta) => void];
      handler({ id: 'tx-2', type: TransactionType.batch } as TransactionMeta);
      return await new Promise(() => undefined);
    });
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.batch,
      nestedTransactions: [
        {
          data: transferData(0),
          to: ARBITRUM_USDC,
          value: '0x0',
          type: TransactionType.perpsWithdraw,
        },
      ],
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(
      jest.mocked(addTransactionBatch).mock.calls[0][0].transactions,
    ).toStrictEqual([
      {
        params: { to: ARBITRUM_USDC, data: transferData(0), value: '0x0' },
        type: TransactionType.perpsLighterWithdraw,
      },
    ]);
  });

  it('leaves a Lighter withdraw batch unchanged while Lighter is selected', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.batch,
      nestedTransactions: [
        { to: ARBITRUM_USDC, type: TransactionType.perpsLighterWithdraw },
      ],
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    expect(addTransactionBatch).not.toHaveBeenCalled();
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('creates the deposit after the address was not an address', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      txParams: { ...hyperliquidDeposit.txParams, from: 'not-an-address' },
    } as never);

    const props: Selection = {
      destination: 'lighter',
      source: 'hyperliquid',
    };
    const { rerender } = renderSync(props);

    expect(mockAddTransaction).not.toHaveBeenCalled();

    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );
    rerender(props);

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });
  });

  it('logs when no Ethereum mainnet client is available', async () => {
    mockFindNetworkClientId.mockReturnValue('');
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'No Ethereum mainnet network client for the Lighter USDC deposit',
        }),
        'Failed to recreate the Perps transaction',
      );
    });
    expect(mockAddTransaction).not.toHaveBeenCalled();
  });

  it('logs when the account lookup rejects', async () => {
    mockControllerCall.mockRejectedValue(new Error('network down'));
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'network down' }),
        'Failed to look up the Lighter account',
      );
    });
    expect(mockAddTransaction).not.toHaveBeenCalled();
  });

  it('logs and allows a retry when adding the transaction fails', async () => {
    mockAddTransaction.mockRejectedValueOnce(new Error('add failed'));
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const props: Selection = {
      destination: 'lighter',
      source: 'hyperliquid',
    };
    const { rerender } = renderSync(props);

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'add failed' }),
        'Failed to recreate the Perps transaction',
      );
    });
    expect(mockRejectRequest).not.toHaveBeenCalled();

    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
    } as never);
    rerender(props);

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledTimes(1);
    });
    expect(mockAddTransaction).toHaveBeenCalledTimes(2);
  });

  it('ignores a lookup failure after the user switches provider', async () => {
    let rejectLookup: (error: Error) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((_resolve, reject) => {
          rejectLookup = reject;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
    });

    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });
    rejectLookup(new Error('network down'));

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
    });
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('does not create the deposit after the user switches back before the lookup finishes', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const addTransactionCallsBefore = mockAddTransaction.mock.calls.length;

    const { rerender } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
    });

    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });
    resolveLookup({ registered: false });

    await waitFor(() => {
      expect(Logger.log).toHaveBeenCalledWith('Lighter account lookup', {
        address: USER,
        exists: false,
      });
    });

    // Wait a bit to ensure no transaction was added
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockAddTransaction).toHaveBeenCalledTimes(addTransactionCallsBefore);
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('does not create the deposit again for the same confirmation', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const props: Selection = {
      destination: 'lighter',
      source: 'hyperliquid',
    };
    const { rerender } = renderSync(props);

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });

    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
    } as never);
    rerender(props);

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);
  });

  it('marks lookup as pending during account verification', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
      expect(result.current.isPending).toBe(true);
    });
    expect(result.current.error).toBeUndefined();

    resolveLookup({ registered: false });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.error).toBeUndefined();
  });

  it('marks lookup as failed when verification rejects', async () => {
    let rejectLookup: (error: Error) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((_resolve, reject) => {
          rejectLookup = reject;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
      expect(result.current.isPending).toBe(true);
    });

    const lookupError = new Error('Network timeout');
    rejectLookup(lookupError);

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.error).toBeDefined();
    expect(result.current.error?.message).toBe('Network timeout');
  });

  it('does not call addTransaction when unmounted before lookup finishes', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const addTransactionCallsBefore = mockAddTransaction.mock.calls.length;

    const { unmount } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
    });

    unmount();

    resolveLookup({ registered: false });

    await waitFor(() => {
      expect(Logger.log).toHaveBeenCalledWith('Lighter account lookup', {
        address: USER,
        exists: false,
      });
    });

    // Wait a bit to ensure no transaction was added
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockAddTransaction).toHaveBeenCalledTimes(addTransactionCallsBefore);
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('marks lookup as failed when replacement fails', async () => {
    setEnteredAmount(hyperliquidDeposit.id, '2000000');
    mockFindNetworkClientId.mockReturnValue('mainnet');
    mockControllerCall.mockResolvedValue({ registered: false });
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );
    mockAddTransaction.mockRejectedValueOnce(new Error('Network error'));

    renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
      expect(result.current.isPending).toBe(true);
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });

    expect(result.current.error).toBeDefined();
    expect(result.current.error?.message).toBe('Network error');
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Network error' }),
      'Failed to recreate the Perps transaction',
    );
  });

  it('continues lookup when transactionMeta object changes with same id and type', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
      expect(result.current.isPending).toBe(true);
    });

    // Simulate transactionMeta object changing (e.g., gas update) but same id/type
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      txParams: {
        ...hyperliquidDeposit.txParams,
        gas: '0x40000', // Different gas value
      },
    } as never);

    rerender({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    // Should still be pending, not cancelled
    expect(result.current.isPending).toBe(true);
    expect(mockControllerCall).toHaveBeenCalledTimes(1); // Not re-fired

    resolveLookup({ registered: false });

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });
    expect(result.current.isPending).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it('stays pending while PerpsController is initializing and runs lookup once initialized', async () => {
    mockControllerCall.mockResolvedValue({ registered: true });
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { store } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { initializationState: InitializationState.Initializing },
    );

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    expect(result.current.isPending).toBe(true);
    expect(mockControllerCall).not.toHaveBeenCalled();

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        initializationState: InitializationState.Initialized,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'PerpsController' },
      });
    });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });
    expect(mockControllerCall).toHaveBeenCalledWith(
      'PerpsController:getExchangeAccountStatus',
      { providerId: 'lighter' },
    );
  });

  it('surfaces error without calling controller when initialization failed', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { initializationState: InitializationState.Failed },
    );

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });

    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
    );
    expect(mockControllerCall).not.toHaveBeenCalled();
  });

  it.each([
    PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
    PERPS_ERROR_CODES.CLIENT_REINITIALIZING,
  ])(
    'keeps lookup pending and retries on %s until controller recovers',
    async (errorCode) => {
      jest.useFakeTimers();
      mockControllerCall
        .mockRejectedValueOnce(new Error(errorCode))
        .mockResolvedValueOnce({ registered: false });
      mockUseTransactionMetadataRequest.mockReturnValue(
        hyperliquidDeposit as never,
      );

      renderSync({ destination: 'lighter', source: 'hyperliquid' });

      const { result } = renderHook(() =>
        useLighterAccountLookupState(hyperliquidDeposit.id),
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(result.current.isPending).toBe(true);
      expect(result.current.error).toBeUndefined();

      await act(async () => {
        jest.advanceTimersByTime(500);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
      expect(result.current.isPending).toBe(false);
    },
  );

  it('surfaces an error if CLIENT_NOT_INITIALIZED retries exhaust', async () => {
    jest.useFakeTimers();
    mockControllerCall.mockRejectedValue(
      new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    for (let attempt = 0; attempt <= 5; attempt += 1) {
      await act(async () => {
        jest.advanceTimersByTime(500);
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    expect(result.current.isPending).toBe(false);
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
    );
    expect(mockAddTransaction).not.toHaveBeenCalled();
  });

  it('fails immediately without retrying on PROVIDER_NOT_FOUND and preserves the blocking alert across metadata updates', async () => {
    mockControllerCall.mockRejectedValue(
      new Error(PERPS_ERROR_CODES.PROVIDER_NOT_FOUND),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );
    const { result: alertResult } = renderHook(() =>
      useLighterAccountLookupAlert(),
    );

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });

    expect(mockControllerCall).toHaveBeenCalledTimes(1);
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
    );
    expect(alertResult.current).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: 'Provider Lighter not available',
        severity: Severity.Danger,
      }),
    ]);

    // Subsequent metadata updates (e.g. quote/gas polls) while type is still perpsDeposit
    // must not wipe the PROVIDER_NOT_FOUND error back to pending.
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      txParams: { ...hyperliquidDeposit.txParams, gas: '0x40000' },
    } as never);
    rerender({ destination: 'lighter', source: 'hyperliquid' });

    expect(mockControllerCall).toHaveBeenCalledTimes(1);
    expect(result.current.isPending).toBe(false);
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
    );
    expect(alertResult.current).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: 'Provider Lighter not available',
        severity: Severity.Danger,
      }),
    ]);

    // Switching back to Hyperliquid clears the error, and picking Lighter again retries.
    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });
    expect(alertResult.current).toStrictEqual([]);

    rerender({ destination: 'lighter', source: 'hyperliquid' });
    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(2);
    });
  });

  it('raises the blocking pending alert while destination is Lighter and type is not yet synced', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender } = renderSync({
      destination: 'hyperliquid',
      source: 'hyperliquid',
    });

    const { result: alertResult } = renderHook(() =>
      useLighterAccountLookupAlert(),
    );
    expect(alertResult.current).toStrictEqual([]);

    rerender({ destination: 'lighter', source: 'hyperliquid' });

    expect(alertResult.current).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        severity: Severity.Info,
      }),
    ]);

    resolveLookup({ registered: false });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });
  });

  it('drops a stale lookup and retries on PROVIDER_LIFECYCLE_STALE', async () => {
    jest.useFakeTimers();
    mockControllerCall
      .mockRejectedValueOnce(
        new Error(PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE),
      )
      .mockResolvedValueOnce({ registered: false });
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.isPending).toBe(true);
    expect(result.current.error).toBeUndefined();

    await act(async () => {
      jest.advanceTimersByTime(0);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    expect(result.current.isPending).toBe(false);
  });

  it('drops PROVIDER_LIFECYCLE_STALE silently for non-deposit withdraw logging', async () => {
    mockControllerCall.mockRejectedValueOnce(
      new Error(PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE),
    );
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledWith(
        'PerpsController:getExchangeAccountStatus',
        { providerId: 'lighter' },
      );
    });

    await Promise.resolve();
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('surfaces an error without calling controller when confirmation from mismatches selected account', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { selectedAddress: OTHER_USER },
    );

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });

    expect(result.current.error?.message).toBe(
      'Lighter account status does not match selected account',
    );
    expect(mockControllerCall).not.toHaveBeenCalled();
  });

  it('drops an in-flight lookup and surfaces an error when the selected account switches mid-lookup', async () => {
    let resolveLookup: (response: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { store } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    const { result } = renderHook(() =>
      useLighterAccountLookupState(hyperliquidDeposit.id),
    );

    await waitFor(() => {
      expect(mockControllerCall).toHaveBeenCalledTimes(1);
      expect(result.current.isPending).toBe(true);
    });

    act(() => {
      Engine.state.AccountsController = createState({
        selectedAddress: OTHER_USER,
      }).engine.backgroundState.AccountsController;
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'AccountsController' },
      });
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.error?.message).toBe(
      'Lighter account status does not match selected account',
    );

    resolveLookup({ registered: true });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('reuses cached Lighter exchangeAccountStatus from useLighterAccountState instead of calling getExchangeAccountStatus again', async () => {
    mockControllerCall.mockResolvedValueOnce({
      exchangeAccountStatus: { accountIndex: 7, registered: true },
      marginUsed: '0',
      returnOnEquity: '0',
      spendableBalance: '10',
      totalBalance: '10',
      unrealizedPnl: '0',
      withdrawableBalance: '10',
    });
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const state = createState();
    const lighterHook = renderHookWithProvider(() => useLighterAccountState(), {
      state,
    });

    await waitFor(() => {
      expect(lighterHook.result.current.status).toBe('ready');
    });

    renderHookWithProvider(
      () =>
        useSyncPerpsLighterTransactionType({
          destination: 'lighter',
          source: 'hyperliquid',
        }),
      { state },
    );

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });
    expect(mockControllerCall).not.toHaveBeenCalledWith(
      'PerpsController:getExchangeAccountStatus',
      expect.anything(),
    );

    lighterHook.unmount();
  });

  it('reuses in-flight Lighter account state started by a child hook on the same mount', async () => {
    let resolveAccountState: (value: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveAccountState = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    function ChildLighterBalance() {
      useLighterAccountState();
      return null;
    }

    function ParentSyncHarness() {
      useSyncPerpsLighterTransactionType({
        destination: 'lighter',
        source: 'hyperliquid',
      });
      return React.createElement(ChildLighterBalance);
    }

    renderWithProvider(React.createElement(ParentSyncHarness), {
      state: createState(),
    });

    expect(mockControllerCall).toHaveBeenCalledTimes(1);
    expect(mockControllerCall).toHaveBeenCalledWith(
      'PerpsController:getAccountState',
      { providerId: 'lighter' },
    );
    expect(mockControllerCall).not.toHaveBeenCalledWith(
      'PerpsController:getExchangeAccountStatus',
      expect.anything(),
    );

    await act(async () => {
      resolveAccountState({
        exchangeAccountStatus: { accountIndex: 9, registered: true },
        marginUsed: '0',
        returnOnEquity: '0',
        spendableBalance: '10',
        totalBalance: '10',
        unrealizedPnl: '0',
        withdrawableBalance: '10',
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });
    expect(mockControllerCall).not.toHaveBeenCalledWith(
      'PerpsController:getExchangeAccountStatus',
      expect.anything(),
    );
  });

  it('propagates failure from an in-flight Lighter account state read without falling back to getExchangeAccountStatus', async () => {
    let rejectAccountState: (error: unknown) => void = () => undefined;
    mockControllerCall.mockImplementation(
      async () =>
        new Promise((_, reject) => {
          rejectAccountState = reject;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    function ChildLighterBalance() {
      useLighterAccountState();
      return null;
    }

    function ParentSyncHarness() {
      useSyncPerpsLighterTransactionType({
        destination: 'lighter',
        source: 'hyperliquid',
      });
      return React.createElement(ChildLighterBalance);
    }

    renderWithProvider(React.createElement(ParentSyncHarness), {
      state: createState(),
    });

    await act(async () => {
      rejectAccountState(new Error(PERPS_ERROR_CODES.PROVIDER_NOT_FOUND));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockControllerCall).not.toHaveBeenCalledWith(
      'PerpsController:getExchangeAccountStatus',
      expect.anything(),
    );
    expect(Logger.error).toHaveBeenCalled();
  });
});
