import React from 'react';
import { renderHook } from '@testing-library/react-hooks';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import useSubmitBridgeTx from './useSubmitBridgeTx';
import {
  DummyQuoteMetadata,
  DummyQuotesNoApproval,
  DummyQuotesWithApproval,
} from '../../../../tests/api-mocking/mock-responses/bridge-api-quotes';
import {
  MetaMetricsSwapsEventSource,
  MoneyAccountAction,
  type QuoteResponse,
} from '@metamask/bridge-controller';
import { backgroundState } from '../../test/initial-root-state';
import { TransactionMeta } from '@metamask/transaction-controller';
import { useABTest } from '../../../hooks';
import { createActiveABTestAssignment } from '../../analytics/activeABTestAssignments';
import { BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE } from '../../../constants/bridge';
import { CHAIN_VALUE_ORDER_AB_KEY } from '../../../components/UI/Bridge/components/BridgeTokenSelector/abTestConfig';
import { MONEY_AS_DEFAULT_DESTINATION_AB_KEY } from '../../../components/UI/Bridge/utils/moneyAsDefaultDestinationAbTestConfig';
import { recordSocialTrade } from '#app/components/UI/SocialLeaderboard/socialActivityStorage';
import { useBridgeSession } from '../../../components/UI/Bridge/hooks/useBridgeSession';
import { loadAssetsForAddresses } from '../../../core/Assets/accountGroupAssetLoader';
import {
  type BridgeToken,
  SecurityDataType,
} from '../../../components/UI/Bridge/types';

type BridgeQuoteResponse = QuoteResponse;
interface MockABTestResult {
  variant: unknown;
  variantName: string;
  isActive: boolean;
}

let mockSubmitTx: jest.Mock<Promise<TransactionMeta>, unknown[]>;
let mockSubmitIntent: jest.Mock<Promise<TransactionMeta>, unknown[]>;
let mockGetMoneyAccount: jest.Mock;

jest.mock('../../../core/Engine', () => {
  mockSubmitTx = jest.fn<Promise<TransactionMeta>, unknown[]>();
  mockSubmitIntent = jest.fn<Promise<TransactionMeta>, unknown[]>();
  mockGetMoneyAccount = jest.fn();
  return {
    controllerMessenger: {},
    context: {
      BridgeStatusController: {
        startPollingForBridgeTxStatus: jest.fn(),
        submitTx: mockSubmitTx,
        submitIntent: mockSubmitIntent,
      },
      MoneyAccountController: {
        getMoneyAccount: mockGetMoneyAccount,
      },
    },
  };
});

jest.mock('../../../core/Assets/accountGroupAssetLoader', () => ({
  loadAssetsForAddresses: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../components/UI/Bridge/hooks/useBridgeSession', () => ({
  useBridgeSession: jest.fn(),
}));

jest.mock('#app/components/UI/SocialLeaderboard/socialActivityStorage', () => ({
  ...jest.requireActual(
    '#app/components/UI/SocialLeaderboard/socialActivityStorage',
  ),
  recordSocialTrade: jest.fn(),
}));

jest.mock('../../../selectors/networkController', () => {
  const original = jest.requireActual('../../../selectors/networkController');
  return {
    ...original,
    selectSelectedNetworkClientId: () => 'mainnet',
    selectEvmNetworkConfigurationsByChainId: jest.fn(() => ({
      '0x1': {
        blockExplorerUrls: ['https://etherscan.io'],
        chainId: '0x1',
        defaultBlockExplorerUrlIndex: 0,
        defaultRpcEndpointIndex: 0,
        name: 'Ethereum Mainnet',
        nativeCurrency: 'ETH',
        rpcEndpoints: [
          {
            networkClientId: 'mainnet',
            type: 'infura',
            url: 'https://mainnet.infura.io/v3/infuraProjectId',
          },
        ],
      },
      '0xa4b1': {
        blockExplorerUrls: ['https://explorer.arbitrum.io'],
        chainId: '0xa4b1',
        defaultBlockExplorerUrlIndex: 0,
        defaultRpcEndpointIndex: 0,
        name: 'Arbitrum One',
        nativeCurrency: 'ETH',
        rpcEndpoints: [
          {
            networkClientId: '3725601d-f497-43aa-9afa-97c26e9033a3',
            type: 'custom',
            url: 'https://arbitrum-mainnet.infura.io/v3/infuraProjectId',
          },
        ],
      },
    })),
  };
});

jest.mock('../../../hooks', () => ({
  useABTest: jest.fn(),
}));

const WALLET_ADDRESS = '0x1234567890123456789012345678901234567890';
const mockLoadAssetsForAddresses = jest.mocked(loadAssetsForAddresses);
const mockUseBridgeSession = jest.mocked(useBridgeSession);

const defaultQuoteParams = {
  walletAddress: WALLET_ADDRESS,
  srcToken: undefined as BridgeToken | undefined,
  destToken: undefined as BridgeToken | undefined,
  slippage: undefined as string | undefined,
};

const mockBridgeSession = (
  quoteParams: Partial<typeof defaultQuoteParams> = {},
) => {
  mockUseBridgeSession.mockReturnValue({
    quoteParams: { ...defaultQuoteParams, ...quoteParams },
  } as ReturnType<typeof useBridgeSession>);
};

const mockStore = configureMockStore();
const inactiveABTestResult: MockABTestResult = {
  variant: undefined,
  variantName: 'control',
  isActive: false,
};

const expectedDefaultQuotesReceivedContext = expect.objectContaining({
  custom_slippage: false,
  slippage_limit: 0,
});
const mockRecordSocialTrade = jest.mocked(recordSocialTrade);
const SOCIAL_BRIDGE_LOCATIONS: MetaMetricsSwapsEventSource[] = [
  MetaMetricsSwapsEventSource.FollowTradingTokenScreen,
  MetaMetricsSwapsEventSource.FollowTradingFeedScreen,
];

const createQuoteResponse = (withIntent = false): BridgeQuoteResponse => {
  const baseQuote = DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0];

  return {
    ...baseQuote,
    ...DummyQuoteMetadata,
    ...(withIntent
      ? {
          quote: {
            ...baseQuote.quote,
            intent: {},
          },
        }
      : {}),
  } as unknown as BridgeQuoteResponse;
};

describe('useSubmitBridgeTx', () => {
  const mockABTests = ({
    chainValueOrder = inactiveABTestResult,
    moneyAsDefault = inactiveABTestResult,
  }: {
    chainValueOrder?: MockABTestResult;
    moneyAsDefault?: MockABTestResult;
  } = {}) => {
    jest
      .mocked(useABTest)
      .mockReset()
      .mockImplementation((flagKey: string) => {
        if (flagKey === CHAIN_VALUE_ORDER_AB_KEY) {
          return chainValueOrder;
        }
        if (flagKey === MONEY_AS_DEFAULT_DESTINATION_AB_KEY) {
          return moneyAsDefault;
        }
        return inactiveABTestResult;
      });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockBridgeSession();
    mockGetMoneyAccount.mockReturnValue(undefined);
    // Default every test to the non-experiment path unless it opts in.
    mockABTests();
  });

  const createWrapper = (mockState = {}, bridgeControllerState = {}) => {
    const store = mockStore({
      engine: {
        backgroundState: {
          ...backgroundState,
          BridgeController: {
            quoteRequest: [
              {
                slippage: 0.5,
              },
            ],
            inputPrimaryDenomination: 'token_amount',
            ...bridgeControllerState,
          },
          BridgeStatusController: {
            startPollingForBridgeTxStatus: jest.fn(),
          },
          SmartTransactionsController: {
            smartTransactionsState: {
              liveness: true,
            },
          },
        },
      },
      bridge: {
        abTestContext: undefined,
        isGasIncludedSTXSendBundleSupported: true,
        slippage: undefined,
        isSlippageUserOverride: false,
      },
      swaps: {
        featureFlags: {
          smart_transactions: {
            mobile_active: true,
          },
          smartTransactions: {
            mobileActive: true,
          },
        },
      },
      ...mockState,
    });
    return ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
  };

  it('should handle bridge transaction without approval', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);

    const txResult = await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitTx).toHaveBeenCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: [
        {
          ...mockQuoteResponse,
          approval: undefined,
        },
      ],
      isStxEnabled: true,
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: undefined,
      tokenSecurityTypeDestination: null,
      batchSellTrades: undefined,
      inputPrimaryDenomination: 'token_amount',
      migrationPhase: '1.5',
      operation: undefined,
    });
    expect(txResult).toEqual({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: expect.any(Number),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    });
    // Re-render with an active assignment to verify submitTx forwards activeAbTests.
    mockABTests({
      chainValueOrder: {
        variant: { orderByValue: true },
        variantName: 'treatment',
        isActive: true,
      },
    });
    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '2',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);

    const { result: activeResult } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await activeResult.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitTx).toHaveBeenLastCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: [
        {
          ...mockQuoteResponse,
          approval: undefined,
        },
      ],
      isStxEnabled: true,
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: [
        expect.objectContaining({
          key: expect.any(String),
          value: 'treatment',
          key_value_pair: expect.stringMatching(/[=]treatment$/u),
        }),
      ],
      tokenSecurityTypeDestination: null,
      batchSellTrades: undefined,
      inputPrimaryDenomination: 'token_amount',
      migrationPhase: '1.5',
      operation: undefined,
    });
  });

  it('should handle bridge transaction with approval', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockQuoteResponse = {
      ...DummyQuotesWithApproval.ETH_11_USDC_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);

    const txResult = await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitTx).toHaveBeenCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: [
        {
          ...mockQuoteResponse,
          approval: mockQuoteResponse.approval ?? undefined,
        },
      ],
      isStxEnabled: true,
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: undefined,
      tokenSecurityTypeDestination: null,
      batchSellTrades: undefined,
      inputPrimaryDenomination: 'token_amount',
      migrationPhase: '1.5',
      operation: undefined,
    });
    expect(txResult).toEqual({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: expect.any(Number),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    });
  });

  it('should propagate errors from approval transaction', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockQuoteResponse = {
      ...DummyQuotesWithApproval.ETH_11_USDC_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    const error = new Error('Approval failed');
    mockSubmitTx.mockRejectedValueOnce(error);

    await expect(
      result.current.submitBridgeTx({
        quoteResponse: mockQuoteResponse,
      }),
    ).rejects.toThrow('Approval failed');
  });

  it('should propagate errors from bridge transaction', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockQuoteResponse = {
      ...DummyQuotesWithApproval.ETH_11_USDC_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    const error = new Error('Bridge transaction failed');
    mockSubmitTx.mockRejectedValueOnce(error);

    await expect(
      result.current.submitBridgeTx({
        quoteResponse: mockQuoteResponse,
      }),
    ).rejects.toThrow('Bridge transaction failed');
  });

  it('should handle errors from serializeQuoteMetadata', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    // Create an invalid quote response that will cause serialization to fail
    const invalidQuoteResponse = {
      ...DummyQuotesWithApproval.ETH_11_USDC_TO_ARB[0],
      ...DummyQuoteMetadata,
      sentAmount: {
        amount: 'NaN', // This will cause serialization to fail
        valueInCurrency: '0',
        usd: '0',
      },
    };

    mockSubmitTx.mockRejectedValueOnce(new Error('Serialization failed'));

    await expect(
      result.current.submitBridgeTx({
        quoteResponse: invalidQuoteResponse,
      }),
    ).rejects.toThrow('Serialization failed');
  });

  it('should throw error when wallet address is not set', async () => {
    mockBridgeSession({ walletAddress: undefined });

    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    await expect(
      result.current.submitBridgeTx({
        quoteResponse: mockQuoteResponse,
      }),
    ).rejects.toThrow('Wallet address is not set');
  });

  it('calls submitIntent for quoteResponse with intent', async () => {
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    const mockIntentResult = {
      chainId: '0x1',
      id: 'intent-1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta;

    mockSubmitIntent.mockResolvedValueOnce(mockIntentResult);

    const baseQuote = DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0];
    const mockQuoteResponse = {
      ...baseQuote,
      ...DummyQuoteMetadata,
      quote: {
        ...baseQuote.quote,
        intent: {
          protocol: 'cowswap',
          order: {
            sellToken: '0x0000000000000000000000000000000000000000',
            buyToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            sellAmount: '1000000000000000000',
            buyAmount: '2000000000',
            validTo: '1234567890',
            appData: '0x',
            appDataHash:
              '0x0000000000000000000000000000000000000000000000000000000000000000',
            receiver: '0x1234567890123456789012345678901234567890',
            feeAmount: '0',
            kind: 'sell',
            partiallyFillable: false,
            sellTokenBalance: 'erc20',
            buyTokenBalance: 'erc20',
          },
          settlementContract: '0x9008D19f58AAbd9eD0D60971565AA8510560ab41',
          typedData: {
            types: {
              EIP712Domain: [
                { name: 'name', type: 'string' },
                { name: 'version', type: 'string' },
                { name: 'chainId', type: 'uint256' },
                { name: 'verifyingContract', type: 'address' },
              ],
              Order: [
                { name: 'sellToken', type: 'address' },
                { name: 'buyToken', type: 'address' },
                { name: 'receiver', type: 'address' },
                { name: 'sellAmount', type: 'uint256' },
                { name: 'buyAmount', type: 'uint256' },
                { name: 'validTo', type: 'uint32' },
                { name: 'appData', type: 'bytes32' },
                { name: 'feeAmount', type: 'uint256' },
                { name: 'kind', type: 'string' },
                { name: 'partiallyFillable', type: 'bool' },
                { name: 'sellTokenBalance', type: 'string' },
                { name: 'buyTokenBalance', type: 'string' },
              ],
            },
            primaryType: 'Order',
            domain: {
              name: 'Gnosis Protocol',
              version: 'v2',
              chainId: 1,
              verifyingContract: '0x9008D19f58AAbd9eD0D60971565AA8510560ab41',
            },
            message: {
              sellToken: '0x0000000000000000000000000000000000000000',
              buyToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
              receiver: '0x1234567890123456789012345678901234567890',
              sellAmount: '1000000000000000000',
              buyAmount: '2000000000',
              validTo: 1234567890,
              appData:
                '0x0000000000000000000000000000000000000000000000000000000000000000',
              feeAmount: '0',
              kind: 'sell',
              partiallyFillable: false,
              sellTokenBalance: 'erc20',
              buyTokenBalance: 'erc20',
            },
          },
        },
      },
    } as unknown as BridgeQuoteResponse;

    const txResult = await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitIntent).toHaveBeenCalledWith({
      quoteResponse: mockQuoteResponse,
      accountAddress: '0x1234567890123456789012345678901234567890',
      location: undefined,
      abTests: undefined,
      activeAbTests: undefined,
      tokenSecurityTypeDestination: null,
      inputPrimaryDenomination: 'token_amount',
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      operation: undefined,
    });
    // Re-render with an active assignment to verify submitIntent forwards activeAbTests.
    mockABTests({
      chainValueOrder: {
        variant: { orderByValue: true },
        variantName: 'treatment',
        isActive: true,
      },
    });
    mockSubmitIntent.mockResolvedValueOnce(mockIntentResult);

    const { result: activeResult } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await activeResult.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitIntent).toHaveBeenLastCalledWith({
      quoteResponse: mockQuoteResponse,
      accountAddress: '0x1234567890123456789012345678901234567890',
      location: undefined,
      abTests: undefined,
      activeAbTests: [
        expect.objectContaining({
          key: expect.any(String),
          value: 'treatment',
          key_value_pair: expect.stringMatching(/[=]treatment$/u),
        }),
      ],
      tokenSecurityTypeDestination: null,
      inputPrimaryDenomination: 'token_amount',
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      operation: undefined,
    });
    expect(mockSubmitTx).not.toHaveBeenCalled();
    expect(txResult).toEqual(mockIntentResult);
  });

  it('forwards caller-supplied active A/B tests via submitTx', async () => {
    const transactionActiveAbTests = [
      createActiveABTestAssignment('callerExperiment', 'treatment'),
    ];
    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };
    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
      transactionActiveAbTests,
    });

    expect(mockSubmitTx).toHaveBeenLastCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: [
        {
          ...mockQuoteResponse,
          approval: undefined,
        },
      ],
      isStxEnabled: true,
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: transactionActiveAbTests,
      tokenSecurityTypeDestination: null,
      batchSellTrades: undefined,
      inputPrimaryDenomination: 'token_amount',
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      operation: undefined,
    });
  });

  it('merges network value order assignment into transaction attribution', async () => {
    mockABTests({
      chainValueOrder: {
        variant: { orderByValue: true },
        variantName: 'treatment',
        isActive: true,
      },
    });
    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });
    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
      transactionActiveAbTests: [
        {
          key: 'existingExperiment',
          value: 'control',
          key_value_pair: 'existingExperiment=control',
        },
      ],
    });

    expect(mockSubmitTx).toHaveBeenLastCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: [
        {
          ...mockQuoteResponse,
          approval: undefined,
        },
      ],
      isStxEnabled: true,
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: [
        {
          key: CHAIN_VALUE_ORDER_AB_KEY,
          value: 'treatment',
          key_value_pair: `${CHAIN_VALUE_ORDER_AB_KEY}=treatment`,
        },
        {
          key: 'existingExperiment',
          value: 'control',
          key_value_pair: 'existingExperiment=control',
        },
      ],
      tokenSecurityTypeDestination: null,
      batchSellTrades: undefined,
      inputPrimaryDenomination: 'token_amount',
      migrationPhase: '1.5',
      operation: undefined,
    });
  });

  it('merges money as default destination assignment into transaction attribution', async () => {
    mockABTests({
      moneyAsDefault: {
        variant: { useMoneyAsDefaultDest: true },
        variantName: 'treatment',
        isActive: true,
      },
    });
    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });
    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitTx).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activeAbTests: [
          createActiveABTestAssignment(
            MONEY_AS_DEFAULT_DESTINATION_AB_KEY,
            'treatment',
          ),
        ],
      }),
    );
  });

  it('forwards tokenSecurityTypeDestination and inputPrimaryDenomination', async () => {
    mockBridgeSession({
      destToken: {
        address: '0x1234567890123456789012345678901234567890',
        symbol: 'SCAM',
        decimals: 18,
        chainId: '0x1',
        securityData: {
          type: SecurityDataType.Malicious,
        },
      },
    });
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(
        {
          bridge: {
            abTestContext: undefined,
            isGasIncludedSTXSendBundleSupported: true,
            slippage: undefined,
            isSlippageUserOverride: false,
          },
        },
        {
          inputPrimaryDenomination: 'fiat_value',
        },
      ),
    });

    const mockQuoteResponse = {
      ...DummyQuotesNoApproval.OP_0_005_ETH_TO_ARB[0],
      ...DummyQuoteMetadata,
    };

    mockSubmitTx.mockResolvedValueOnce({
      chainId: '0x1',
      id: '1',
      networkClientId: '1',
      status: 'submitted',
      time: Date.now(),
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
      },
    } as TransactionMeta);

    await result.current.submitBridgeTx({
      quoteResponse: mockQuoteResponse,
    });

    expect(mockSubmitTx).toHaveBeenCalledWith({
      accountAddress: '0x1234567890123456789012345678901234567890',
      quoteResponses: expect.any(Object),
      isStxEnabled: expect.any(Boolean),
      quotesReceivedContext: expectedDefaultQuotesReceivedContext,
      location: undefined,
      abTests: undefined,
      activeAbTests: undefined,
      tokenSecurityTypeDestination: 'Malicious',
      inputPrimaryDenomination: 'fiat_value',
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      operation: undefined,
    });
  });

  it('submits a money deposit and refreshes the money account assets', async () => {
    const moneyAccountAddress = '0xaca92e438df0b2401ff60da7e4337b687a2435da';
    mockBridgeSession({
      destToken: {
        address: moneyAccountAddress,
        symbol: 'MUSD',
        decimals: 6,
        chainId: '0x1',
        isMoneyToken: true,
      },
    });
    mockGetMoneyAccount.mockReturnValue({ address: moneyAccountAddress });
    mockSubmitTx.mockResolvedValueOnce({} as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await result.current.submitBridgeTx({
      quoteResponse: createQuoteResponse(),
    });

    expect(mockSubmitTx).toHaveBeenCalledWith(
      expect.objectContaining({ operation: MoneyAccountAction.Deposit }),
    );
    expect(mockLoadAssetsForAddresses).toHaveBeenCalledWith([
      moneyAccountAddress,
    ]);
  });

  it('submits a money withdraw without refreshing assets when no money account is set', async () => {
    mockBridgeSession({
      srcToken: {
        address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
        symbol: 'MUSD',
        decimals: 6,
        chainId: '0x1',
        isMoneyToken: true,
      },
    });
    mockGetMoneyAccount.mockReturnValue(undefined);
    mockSubmitTx.mockResolvedValueOnce({} as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await result.current.submitBridgeTx({
      quoteResponse: createQuoteResponse(),
    });

    expect(mockSubmitTx).toHaveBeenCalledWith(
      expect.objectContaining({ operation: MoneyAccountAction.Withdraw }),
    );
    expect(mockLoadAssetsForAddresses).not.toHaveBeenCalled();
  });

  it.each(SOCIAL_BRIDGE_LOCATIONS)(
    'records social activity after submitTx from %s',
    async (location) => {
      const callOrder: string[] = [];
      mockRecordSocialTrade.mockImplementation(() => {
        callOrder.push('record');
      });
      mockSubmitTx.mockImplementation(async () => {
        callOrder.push('submitTx');
        return {} as TransactionMeta;
      });
      const { result } = renderHook(() => useSubmitBridgeTx(), {
        wrapper: createWrapper(),
      });

      await result.current.submitBridgeTx({
        quoteResponse: createQuoteResponse(),
        location,
      });

      expect(mockRecordSocialTrade).toHaveBeenCalledWith();
      expect(callOrder).toStrictEqual(['submitTx', 'record']);
    },
  );

  it.each(SOCIAL_BRIDGE_LOCATIONS)(
    'records social activity after submitIntent from %s',
    async (location) => {
      const callOrder: string[] = [];
      mockRecordSocialTrade.mockImplementation(() => {
        callOrder.push('record');
      });
      mockSubmitIntent.mockImplementation(async () => {
        callOrder.push('submitIntent');
        return {} as TransactionMeta;
      });
      const { result } = renderHook(() => useSubmitBridgeTx(), {
        wrapper: createWrapper(),
      });

      await result.current.submitBridgeTx({
        quoteResponse: createQuoteResponse(true),
        location,
      });

      expect(mockRecordSocialTrade).toHaveBeenCalledWith();
      expect(callOrder).toStrictEqual(['submitIntent', 'record']);
    },
  );

  it('does not record activity for a non-social bridge location', async () => {
    mockSubmitTx.mockResolvedValueOnce({} as TransactionMeta);
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await result.current.submitBridgeTx({
      quoteResponse: createQuoteResponse(),
      location: MetaMetricsSwapsEventSource.TokenView,
    });

    expect(mockRecordSocialTrade).not.toHaveBeenCalled();
  });

  it('does not record activity when bridge submission throws', async () => {
    mockSubmitTx.mockRejectedValueOnce(new Error('submit failed'));
    const { result } = renderHook(() => useSubmitBridgeTx(), {
      wrapper: createWrapper(),
    });

    await expect(
      result.current.submitBridgeTx({
        quoteResponse: createQuoteResponse(),
        location: MetaMetricsSwapsEventSource.FollowTradingTokenScreen,
      }),
    ).rejects.toThrow('submit failed');

    expect(mockRecordSocialTrade).not.toHaveBeenCalled();
  });
});
