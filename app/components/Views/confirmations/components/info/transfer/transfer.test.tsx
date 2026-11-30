import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { transferConfirmationState } from '../../../../../../util/test/confirm-data-helpers';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';
import { useAutomaticTransactionPayToken } from '../../../hooks/pay/useAutomaticTransactionPayToken';
import { useConfirmActions } from '../../../hooks/useConfirmActions';
import { useConfirmReject } from '../../../hooks/useConfirmReject';
import { useConfirmationMetricEvents } from '../../../hooks/metrics/useConfirmationMetricEvents';
import { ConfirmationRowComponentIDs } from '../../../ConfirmationView.testIds';
import { getNavbar } from '../../UI/navbar/navbar';
import Transfer from './transfer';

jest.mock('../../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../../util/navigation/navUtils'),
  useParams: jest.fn().mockReturnValue({
    params: {
      maxValueMode: false,
    },
  }),
}));

jest.mock('../../../hooks/useTokenAmount', () => ({
  useTokenAmount: jest.fn(() => ({
    usdValue: '3.359625',
  })),
}));

jest.mock('../../../hooks/useTransferAssetType', () => ({
  useTransferAssetType: jest.fn(() => ({
    assetType: 'erc20',
  })),
}));

jest.mock('../../../../../hooks/AssetPolling/AssetPollingProvider', () => ({
  AssetPollingProvider: () => null,
}));

jest.mock('../../../../../../core/Engine', () => {
  const { otherControllersMock } = jest.requireActual(
    '../../../__mocks__/controllers/other-controllers-mock',
  );
  return {
    getTotalEvmFiatAccountBalance: () => ({ tokenFiat: 10 }),
    context: {
      NetworkController: {
        getNetworkConfigurationByNetworkClientId: jest.fn(),
      },
      PhishingController: {
        checkAddressPoisoning: jest.fn().mockReturnValue([]),
      },
      GasFeeController: {
        startPolling: jest.fn(),
        stopPollingByPollingToken: jest.fn(),
      },
      TransactionController: {
        updateTransaction: jest.fn(),
        getTransactions: jest.fn().mockReturnValue([]),
        getNonceLock: jest
          .fn()
          .mockResolvedValue({ nextNonce: 2, releaseLock: jest.fn() }),
      },
      KeyringController: {
        state: otherControllersMock.engine.backgroundState.KeyringController,
      },
    },
  };
});

jest.mock('../../../hooks/useConfirmActions', () => ({
  useConfirmActions: jest.fn(),
}));

jest.mock('../../../hooks/useConfirmReject', () => ({
  useConfirmReject: jest.fn(),
}));

jest.mock('../../UI/navbar/navbar', () => ({
  getNavbar: jest.fn(),
}));

jest.mock('../../../hooks/metrics/useConfirmationMetricEvents', () => ({
  useConfirmationMetricEvents: jest.fn(),
}));

jest.mock('../../../hooks/ui/useClearConfirmationOnBackSwipe', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../../hooks/pay/useAutomaticTransactionPayToken', () => ({
  useAutomaticTransactionPayToken: jest.fn(),
}));

jest.mock('../../../components/UI/animated-pulse', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const noop = () => undefined;
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: jest.fn(),
      setOptions: jest.fn(),
      addListener: jest.fn().mockReturnValue(noop),
    }),
  };
});

describe('Transfer', () => {
  const mockUseClearConfirmationOnBackSwipe = jest.mocked(
    useClearConfirmationOnBackSwipe,
  );
  const mockTrackPageViewedEvent = jest.fn();
  const mockUseConfirmActions = jest.mocked(useConfirmActions);
  const mockUseConfirmReject = jest.mocked(useConfirmReject);
  const mockUseConfirmationMetricEvents = jest.mocked(
    useConfirmationMetricEvents,
  );
  const mockSetConfirmationMetric = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseConfirmActions.mockReturnValue({
      onReject: jest.fn(),
      onConfirm: jest.fn(),
    });
    mockUseConfirmReject.mockReturnValue({ onReject: jest.fn() });

    mockUseConfirmationMetricEvents.mockReturnValue({
      trackPageViewedEvent: mockTrackPageViewedEvent,
      setConfirmationMetric: mockSetConfirmationMetric,
    } as unknown as ReturnType<typeof useConfirmationMetricEvents>);
  });

  it('renders expected elements', () => {
    const mockOnReject = jest.fn();
    mockUseConfirmActions.mockImplementation(() => ({
      onConfirm: jest.fn(),
      onReject: mockOnReject,
    }));
    mockUseConfirmReject.mockImplementation(() => ({ onReject: mockOnReject }));

    const { getByText } = renderWithProvider(<Transfer />, {
      state: transferConfirmationState,
    });

    expect(mockUseClearConfirmationOnBackSwipe).toHaveBeenCalled();
    expect(
      getByText('0xDc47789de4ceFF0e8Fe9D15D728Af7F17550c164'),
    ).toBeDefined();
    expect(getByText('Network fee')).toBeDefined();
    expect(getByText('Network')).toBeDefined();
    expect(getNavbar).toHaveBeenCalled();
    expect(getNavbar).toHaveBeenCalledWith({
      title: '',
      onReject: mockOnReject,
      addBackButton: true,
      theme: expect.any(Object),
      mmPayRequestInProgressNavHandler: expect.objectContaining({
        current: false,
      }),
    });
    expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
      properties: {
        transaction_transfer_usd_value: '3.359625',
        asset_type: 'erc20',
      },
    });
    expect(useAutomaticTransactionPayToken).not.toHaveBeenCalled();
  });

  it('renders PayWithRow and runs automatic pay token selection when isTrueExactOutput is enabled', () => {
    const txId =
      transferConfirmationState.engine.backgroundState.TransactionController
        .transactions[0].id;
    const stateWithExactOutput = {
      ...transferConfirmationState,
      engine: {
        ...transferConfirmationState.engine,
        backgroundState: {
          ...transferConfirmationState.engine.backgroundState,
          TransactionPayController: {
            transactionData: {
              [txId]: {
                isTrueExactOutput: true,
                isLoading: false,
                tokens: [
                  {
                    address:
                      '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as const,
                    amountFiat: '25',
                    amountHuman: '25',
                    amountRaw: '25000000',
                    amountUsd: '25',
                    balanceFiat: '0',
                    balanceHuman: '0',
                    balanceRaw: '0',
                    balanceUsd: '0',
                    chainId: '0x2105' as const,
                    decimals: 6,
                    skipIfBalance: false,
                    symbol: 'USDC',
                  },
                ],
                sourceAmounts: [
                  {
                    sourceAmountHuman: '25',
                    sourceAmountRaw: '25000000',
                    targetTokenAddress:
                      '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as const,
                  },
                ],
                fiatPayment: {},
              },
            },
          },
        },
      },
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    const { getByTestId, queryByText } = renderWithProvider(
      <QueryClientProvider client={queryClient}>
        <Transfer />
      </QueryClientProvider>,
      {
        state: stateWithExactOutput,
      },
    );

    expect(useAutomaticTransactionPayToken).toHaveBeenCalled();
    expect(getByTestId(ConfirmationRowComponentIDs.PAY_WITH)).toBeDefined();
    expect(getByTestId('bridge-fee-row')).toBeDefined();
    expect(queryByText('Network fee')).toBeNull();
    queryClient.clear();
  });
});
