import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Provider } from 'react-redux';
import {
  InitializationState,
  PERPS_ERROR_CODES,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';
import { LIGHTER_BRIDGE_CONFIG } from '@metamask/perps-controller/constants/lighterConfig';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  act,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { merge } from 'lodash';

import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import configureStore from '../../../../../util/test/configureStore';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import {
  addTransaction,
  addTransactionBatch,
} from '../../../../../util/transaction-controller';
import { generateTransferData } from '../../../../../util/transactions';
import { ConfirmationFooterSelectorIDs } from '../../ConfirmationView.testIds';
import { CustomAmountConfirmButton } from '../../components/custom-amount/custom-amount-confirm-button';
import { AlertKeys } from '../../constants/alerts';
import { AlertsContextProvider } from '../../context/alert-system-context';
import {
  ConfirmationContextProvider,
  useConfirmationContext,
} from '../../context/confirmation-context';
import { CustomAmountStage } from '../custom-amount/useCustomAmountStage';
import { Severity } from '../../types/alerts';
import { parseStandardTokenTransactionData } from '../../utils/transaction';
import { useLighterAccountLookupAlert } from '../alerts/useLighterAccountLookupAlert';
import { useConfirmActions } from '../useConfirmActions';
import { useSyncPerpsLighterTransactionType } from './useSyncPerpsLighterTransactionType';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    ApprovalController: {
      rejectRequest: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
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

jest.mock('../useConfirmActions', () => ({
  useConfirmActions: jest.fn(),
}));

jest.mock('../../components/modals/multiple-alert-modal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'mock-route', name: 'MockScreen', params: {} }),
}));

const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);
const mockUseConfirmActions = jest.mocked(useConfirmActions);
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

let mockTransactionPayData: Record<
  string,
  { isLoading: boolean; tokens: { amountHuman: string; amountRaw: string }[] }
> = {};

function setEnteredAmount(transactionId: string, amountRaw: string): void {
  mockTransactionPayData = {
    ...mockTransactionPayData,
    [transactionId]: {
      isLoading: false,
      tokens: [{ amountHuman: '0', amountRaw }],
    },
  };
}

function createState({
  exchangeAccountStatuses = {
    lighter: {
      accountAddress: USER,
      registered: false,
      status: 'ready',
      updatedAt: 1,
    },
  },
  initializationState = InitializationState.Initialized,
  selectedAddress = USER,
}: {
  exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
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
            exchangeAccountStatuses,
            initializationState,
          },
          TransactionPayController: {
            transactionData: mockTransactionPayData,
          },
        },
      },
    },
  );
}

function renderSync(
  initialProps: Selection,
  options: {
    exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
    initializationState?: InitializationState;
    selectedAddress?: string;
  } = {},
) {
  let currentProps = initialProps;
  const state = createState(options);
  const store = configureStore(state);
  jest
    .requireMock<{
      _updateMockState: (value: typeof state) => void;
    }>('../../../../../store')
    ._updateMockState(state);

  const view = renderHook(
    () => {
      useSyncPerpsLighterTransactionType(currentProps);
      return {
        alerts: useLighterAccountLookupAlert(),
        context: useConfirmationContext(),
      };
    },
    {
      wrapper: ({ children }: { children: React.ReactNode }) =>
        React.createElement(
          Provider,
          { store } as React.ComponentProps<typeof Provider>,
          React.createElement(ConfirmationContextProvider, null, children),
        ),
    },
  );

  return {
    ...view,
    rerender: (nextProps: Selection) => {
      currentProps = nextProps;
      view.rerender(undefined);
    },
    store,
  };
}

function renderSyncWithConfirmButton(
  initialProps: Selection,
  options: {
    exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
    initializationState?: InitializationState;
    selectedAddress?: string;
  } = {},
) {
  const state = createState(options);
  const store = configureStore(state);
  jest
    .requireMock<{
      _updateMockState: (value: typeof state) => void;
    }>('../../../../../store')
    ._updateMockState(state);

  const SyncConfirmHarness = (props: Selection): React.ReactElement => {
    useSyncPerpsLighterTransactionType(props);
    const alerts = useLighterAccountLookupAlert();
    return React.createElement(
      AlertsContextProvider,
      { alerts } as React.ComponentProps<typeof AlertsContextProvider>,
      React.createElement(CustomAmountConfirmButton, {
        isDisabled: false,
        stage: CustomAmountStage.ShowTotals,
      }),
    );
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, retry: false } },
  });

  const wrap = (props: Selection): React.ReactElement =>
    React.createElement(
      QueryClientProvider,
      { client: queryClient } as React.ComponentProps<
        typeof QueryClientProvider
      >,
      React.createElement(
        Provider,
        { store } as React.ComponentProps<typeof Provider>,
        React.createElement(
          ConfirmationContextProvider,
          null,
          React.createElement(SyncConfirmHarness, props),
        ),
      ),
    );

  const view = render(wrap(initialProps));

  return {
    ...view,
    rerender: (nextProps: Selection) => {
      view.rerender(wrap(nextProps));
    },
    store,
  };
}

describe('useSyncPerpsLighterTransactionType', () => {
  const mockOnConfirm = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();
    mockOnConfirm.mockResolvedValue(undefined);
    mockUseConfirmActions.mockReturnValue({
      onConfirm: mockOnConfirm,
      onReject: jest.fn(),
    });
    mockFindNetworkClientId.mockReturnValue('mainnet');
    mockAddTransaction.mockResolvedValue({
      transactionMeta: { id: 'tx-2' },
    } as never);
    mockTransactionPayData = {};
    setEnteredAmount('tx-1', '2000000');

    mockControllerCall.mockImplementation(((
      action: string,
      params: Record<string, unknown>,
    ) => {
      if (action === 'PerpsController:getDepositDescriptor') {
        if (params.amountUsdc === '0') {
          return {
            calls: [],
            chainId: 'eip155:1',
            kind: 'draft',
          } as never;
        }
        if (params.accountExists) {
          return {
            calls: [],
            chainId: 'eip155:1',
            kind: 'existingAccount',
            requiredAsset: {
              address: usdcContract,
              amount: '0x1e8480',
              assetId: 'lighter:mainnet/perps:usdc',
              standard: 'erc20',
            },
          } as never;
        }
        return {
          calls: [
            { data: '0x095ea7b3', to: usdcContract, value: '0x0' },
            { data: '0x8a857083', to: bridgeContract, value: '0x0' },
          ],
          chainId: 'eip155:1',
          kind: 'accountCreation',
          requiredAsset: {
            address: usdcContract,
            amount: '0x1e8480',
            standard: 'erc20',
          },
        } as never;
      }
      if (action === 'PerpsController:getWithdrawRequiredAsset') {
        return {
          chainId: 'eip155:42161',
          requiredAsset: {
            address: params.tokenAddress,
            amount: '0x1e8480',
            assetId: 'lighter:mainnet/perps:usdc',
            standard: 'erc20',
          },
        } as never;
      }
      return undefined as never;
    }) as never);
  });

  it('creates a mainnet Lighter account-creation deposit and rejects the Hyperliquid one when the address is unregistered', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync({ destination: 'lighter', source: 'hyperliquid' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    expect(mockControllerCall).toHaveBeenCalledWith(
      'PerpsController:getDepositDescriptor',
      {
        accountAddress: USER,
        accountExists: false,
        amountUsdc: '2',
        providerId: 'lighter',
      },
    );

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
    expect(options.requiredAssets?.[0]).toStrictEqual(
      expect.objectContaining({
        address: usdcContract,
        amount: '0x1e8480',
        standard: 'erc20',
      }),
    );
  });

  it('creates a Lighter deposit without calldata and with Lighter assetId when registered', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      {
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: USER,
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
      },
    );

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
  });

  it.each(['0', undefined])(
    'creates a draft Lighter deposit when the raw amount is %s',
    async (amountRaw) => {
      if (amountRaw === undefined) {
        mockTransactionPayData = {};
      } else {
        setEnteredAmount('tx-1', amountRaw);
      }
      mockUseTransactionMetadataRequest.mockReturnValue(
        hyperliquidDeposit as never,
      );

      renderSync({ destination: 'lighter', source: 'hyperliquid' });

      await waitFor(() => {
        expect(mockRejectRequest).toHaveBeenCalledWith(
          'tx-1',
          expect.anything(),
        );
      });

      const [params, options] = mockAddTransaction.mock.calls[0];
      expect(params).toStrictEqual({ from: USER, to: USER, value: '0x0' });
      expect(options.nestedTransactions).toBeUndefined();
      expect(options.requiredAssets).toBeUndefined();
    },
  );

  it('keeps the open confirmation when the stored raw amount is malformed', async () => {
    setEnteredAmount('tx-1', 'invalid');
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(result.current.context.lighterProviderSync?.error).toBeInstanceOf(
        SyntaxError,
      );
    });
    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });

  it('creates a draft descriptor and records lighterDepositError when switching with a sub-minimum Hyperliquid amount', async () => {
    setEnteredAmount('tx-1', '500000');
    mockControllerCall.mockImplementation(((
      action: string,
      params: Record<string, unknown>,
    ) => {
      if (
        action === 'PerpsController:getDepositDescriptor' &&
        params.amountUsdc === '0.5'
      ) {
        throw new Error(PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID);
      }
      return { calls: [], chainId: 'eip155:1', kind: 'draft' } as never;
    }) as never);
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    expect(result.current.context.lighterDepositError).toStrictEqual({
      errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
      transactionId: 'tx-2',
    });
    const [, options] = mockAddTransaction.mock.calls[0];
    expect(options.nestedTransactions).toBeUndefined();
    expect(options.requiredAssets).toBeUndefined();
  });

  it('recreates the Hyperliquid deposit with the amount committed on Lighter', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender, store } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledTimes(1);
    });

    setEnteredAmount('tx-2', '80000000');
    act(() => {
      Engine.state.TransactionPayController = {
        ...backgroundState.TransactionPayController,
        transactionData: mockTransactionPayData as never,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'TransactionPayController' },
      });
    });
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

  it('recreates a withdraw as a Lighter withdraw via PerpsController:getWithdrawRequiredAsset', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    renderSync({ destination: 'hyperliquid', source: 'lighter' });

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });

    expect(mockControllerCall).toHaveBeenCalledWith(
      'PerpsController:getWithdrawRequiredAsset',
      {
        amountUsdc: '2',
        providerId: 'lighter',
        tokenAddress: ARBITRUM_USDC,
      },
    );

    const [params, options] = mockAddTransaction.mock.calls[0];
    expect(params).toStrictEqual(hyperliquidDeposit.txParams);
    expect(options).toStrictEqual({
      nestedTransactions: hyperliquidDeposit.nestedTransactions,
      networkClientId: 'arbitrum',
      origin: 'metamask',
      requireApproval: true,
      requiredAssets: [
        {
          address: ARBITRUM_USDC,
          amount: '0x1e8480',
          assetId: 'lighter:mainnet/perps:usdc',
          standard: 'erc20',
        },
      ],
      type: TransactionType.perpsLighterWithdraw,
    });
  });

  it('recreates a withdraw batch as a Lighter withdraw batch', async () => {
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

  it('creates the deposit after the address becomes valid', async () => {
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

  it('logs and blocks when no Ethereum mainnet client is available', async () => {
    mockFindNetworkClientId.mockReturnValue('');
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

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
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        severity: Severity.Danger,
      }),
    ]);
  });

  it('stays pending while exchangeAccountStatuses.lighter is loading and creates deposit once ready', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result, store } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      {
        exchangeAccountStatuses: {
          lighter: { accountAddress: USER, status: 'loading' },
        },
      },
    );

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        severity: Severity.Info,
      }),
    ]);

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: USER,
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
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
  });

  it('surfaces a provider-unavailable danger alert when exchangeAccountStatuses.lighter errors with PROVIDER_NOT_FOUND', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { rerender, result } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      {
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: USER,
            error: PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
            status: 'error',
          },
        },
      },
    );

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        message: 'Provider Lighter not available',
        severity: Severity.Danger,
      }),
    ]);

    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });
    expect(result.current.alerts).toStrictEqual([]);
  });

  it('surfaces an error without calling PerpsController when confirmation from mismatches selected account', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { selectedAddress: OTHER_USER },
    );

    expect(mockControllerCall).not.toHaveBeenCalled();
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        severity: Severity.Danger,
      }),
    ]);
  });

  it('stays pending while PerpsController is initializing and creates deposit once initialized', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result, store } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { initializationState: InitializationState.Initializing },
    );

    expect(mockControllerCall).not.toHaveBeenCalled();
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupPending,
        severity: Severity.Info,
      }),
    ]);

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: USER,
            registered: false,
            status: 'ready',
            updatedAt: 1,
          },
        },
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
  });

  it('surfaces an error without calling PerpsController when initialization failed', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { result } = renderSync(
      { destination: 'lighter', source: 'hyperliquid' },
      { initializationState: InitializationState.Failed },
    );

    expect(mockControllerCall).not.toHaveBeenCalled();
    expect(result.current.alerts).toStrictEqual([
      expect.objectContaining({
        isBlocking: true,
        key: AlertKeys.LighterAccountLookupFailed,
        severity: Severity.Danger,
      }),
    ]);
  });

  it('clears sync state on unmount and still rejects the previous request once addTransaction settles', async () => {
    type AddTransactionResult = Awaited<ReturnType<typeof addTransaction>>;
    let resolveAdd: (value: AddTransactionResult) => void = () => undefined;
    mockAddTransaction.mockImplementation(
      async () =>
        new Promise<AddTransactionResult>((resolve) => {
          resolveAdd = resolve;
        }),
    );
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidDeposit as never,
    );

    const { unmount } = renderSync({
      destination: 'lighter',
      source: 'hyperliquid',
    });

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });

    unmount();
    resolveAdd({
      result: Promise.resolve('0x1'),
      transactionMeta: { id: 'tx-2' },
    } as AddTransactionResult);

    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledTimes(1);
    });
  });

  it('blocks confirmation during PerpsController initialization when switching a Hyperliquid withdraw to Lighter and releases only once the Lighter withdraw is active', async () => {
    type AddTransactionResult = Awaited<ReturnType<typeof addTransaction>>;
    let resolveAdd: (value: AddTransactionResult) => void = () => undefined;
    mockAddTransaction.mockImplementation(
      async () =>
        new Promise<AddTransactionResult>((resolve) => {
          resolveAdd = resolve;
        }),
    );

    const hyperliquidWithdraw = {
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    };
    mockUseTransactionMetadataRequest.mockReturnValue(
      hyperliquidWithdraw as never,
    );

    const { getByTestId, rerender, store } = renderSyncWithConfirmButton(
      { destination: 'hyperliquid', source: 'lighter' },
      { initializationState: InitializationState.Initializing },
    );

    expect(mockControllerCall).not.toHaveBeenCalled();
    expect(mockAddTransaction).not.toHaveBeenCalled();

    const confirmButton = () =>
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);
    expect(confirmButton()).toBeDisabled();
    await act(async () => {
      fireEvent.press(confirmButton());
    });
    expect(mockOnConfirm).not.toHaveBeenCalled();

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: USER,
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
        initializationState: InitializationState.Initialized,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'PerpsController' },
      });
    });

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });

    // Still blocked while addTransaction is in flight on the Hyperliquid tx.
    expect(confirmButton()).toBeDisabled();
    await act(async () => {
      fireEvent.press(confirmButton());
    });
    expect(mockOnConfirm).not.toHaveBeenCalled();

    // Still blocked after addTransaction resolves if the old tx is still open.
    await act(async () => {
      resolveAdd({
        result: Promise.resolve('0x1'),
        transactionMeta: { id: 'tx-2' },
      } as AddTransactionResult);
    });
    await waitFor(() => {
      expect(mockRejectRequest).toHaveBeenCalledWith('tx-1', expect.anything());
    });
    expect(confirmButton()).toBeDisabled();

    // Released only once the open transaction matches the selected provider.
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidWithdraw,
      id: 'tx-2',
      type: TransactionType.perpsLighterWithdraw,
    } as never);
    rerender({ destination: 'hyperliquid', source: 'lighter' });

    expect(confirmButton()).toBeEnabled();
    await act(async () => {
      fireEvent.press(confirmButton());
    });
    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
  });

  it('blocks confirmation when switching a Hyperliquid withdraw to Lighter after PerpsController initialization fails', async () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    const { getByTestId, rerender } = renderSyncWithConfirmButton(
      { destination: 'hyperliquid', source: 'lighter' },
      { initializationState: InitializationState.Failed },
    );

    expect(mockControllerCall).not.toHaveBeenCalled();
    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
      }),
      'Failed to recreate the Perps transaction',
    );

    const confirmButton = () =>
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);
    expect(confirmButton()).toBeDisabled();
    await act(async () => {
      fireEvent.press(confirmButton());
    });
    expect(mockOnConfirm).not.toHaveBeenCalled();

    // Switching back to Hyperliquid matches the open tx and releases the block.
    rerender({ destination: 'hyperliquid', source: 'hyperliquid' });

    expect(confirmButton()).toBeEnabled();
    await act(async () => {
      fireEvent.press(confirmButton());
    });
    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
  });

  it('blocks confirmation with a lookup error when recreating a Lighter withdraw fails', async () => {
    mockControllerCall.mockImplementation(((action: string) => {
      if (action === 'PerpsController:getWithdrawRequiredAsset') {
        throw new Error(PERPS_ERROR_CODES.PROVIDER_NOT_FOUND);
      }
      return undefined as never;
    }) as never);
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...hyperliquidDeposit,
      type: TransactionType.perpsWithdraw,
    } as never);

    const { result } = renderSync({
      destination: 'hyperliquid',
      source: 'lighter',
    });

    await waitFor(() => {
      expect(result.current.alerts).toStrictEqual([
        expect.objectContaining({
          isBlocking: true,
          key: AlertKeys.LighterAccountLookupFailed,
          message: 'Provider Lighter not available',
          severity: Severity.Danger,
        }),
      ]);
    });
    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });
});
