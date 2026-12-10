import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import {
  useNavigation,
  useRoute,
  StackActions,
} from '@react-navigation/native';
import PerpsOrderRedirect from './PerpsOrderRedirect';
import { usePerpsConnection } from '../hooks/usePerpsConnection';
import { usePerpsTrading } from '../hooks/usePerpsTrading';
import usePerpsToasts from '../hooks/usePerpsToasts';
import Routes from '../../../../constants/navigation/Routes';
import Logger from '../../../../util/Logger';
import { CONFIRMATION_HEADER_CONFIG } from '../constants/perpsConfig';
import { usePerpsScreenVsBottomSheetAbTest } from '../hooks/usePerpsScreenVsBottomSheetAbTest';
import {
  failPerpsTradeSheetInteractiveTrace,
  startPerpsTradeSheetInteractiveTrace,
} from '../utils/perpsTradeSheetInteractiveTrace';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller';

// Legacy deposit lifecycle cases retain the Hyperliquid route. Lighter routing
// is covered with real Redux state in PerpsOrderRedirect.view.test.tsx.
let mockOrderProvider = 'hyperliquid';
jest.mock('react-redux', () => ({
  useSelector: () => mockOrderProvider,
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
  useRoute: jest.fn(),
  StackActions: {
    replace: jest.fn(),
  },
}));

jest.mock('../hooks/usePerpsConnection', () => ({
  usePerpsConnection: jest.fn(),
}));

jest.mock('../hooks/usePerpsTrading', () => ({
  usePerpsTrading: jest.fn(),
}));

jest.mock('../hooks/usePerpsToasts', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../hooks/usePerpsScreenVsBottomSheetAbTest', () => ({
  usePerpsScreenVsBottomSheetAbTest: jest.fn(),
}));

jest.mock('../utils/perpsTradeSheetInteractiveTrace', () => ({
  startPerpsTradeSheetInteractiveTrace: jest.fn(),
  failPerpsTradeSheetInteractiveTrace: jest.fn(),
}));

const MockPerpsLoader = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('../components/PerpsLoader', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => MockPerpsLoader(props),
}));

jest.mock('../../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

jest.mock('../../../../util/errorUtils', () => ({
  ensureError: jest.fn((e) => (e instanceof Error ? e : new Error(String(e)))),
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockDepositWithOrder = jest.fn();
const mockShowToast = jest.fn();
const mockToastOptions = {
  accountManagement: {
    oneClickTrade: {
      txCreationFailed: { variant: 'error', label: 'Failed' },
    },
  },
};

const mockUseNavigation = jest.mocked(useNavigation);
const mockUseRoute = jest.mocked(useRoute);
const mockUsePerpsConnection = jest.mocked(usePerpsConnection);
const mockUsePerpsTrading = jest.mocked(usePerpsTrading);
const mockUsePerpsToasts = jest.mocked(usePerpsToasts);
const mockUsePerpsScreenVsBottomSheetAbTest = jest.mocked(
  usePerpsScreenVsBottomSheetAbTest,
);

describe('PerpsOrderRedirect', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOrderProvider = 'hyperliquid';

    mockUseNavigation.mockReturnValue({
      navigate: mockNavigate,
      goBack: mockGoBack,
      dispatch: mockDispatch,
    } as never);

    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: { direction: 'long', asset: 'ETH' },
    } as never);

    mockUsePerpsTrading.mockReturnValue({
      depositWithOrder: mockDepositWithOrder,
    } as never);

    mockUsePerpsToasts.mockReturnValue({
      showToast: mockShowToast,
      PerpsToastOptions: mockToastOptions,
    } as never);

    mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
      useBottomSheet: false,
    });
  });

  it('renders loader with preparing message', () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: false,
      isInitialized: false,
    } as never);

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    expect(MockPerpsLoader).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Preparing order...',
        fullScreen: false,
      }),
    );
  });

  it('does not call depositWithOrder when WebSocket is not ready', () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: false,
      isInitialized: false,
    } as never);

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    expect(mockDepositWithOrder).not.toHaveBeenCalled();
  });

  it('calls depositWithOrder when WebSocket is ready', async () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(mockDepositWithOrder).toHaveBeenCalledTimes(1);
    });
  });

  it('shows toast and goes back when depositWithOrder fails', async () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockRejectedValue(new Error('Failed to create order'));

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        mockToastOptions.accountManagement.oneClickTrade.txCreationFailed,
      );
      expect(mockGoBack).toHaveBeenCalled();
    });
    expect(mockDepositWithOrder).toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledWith(expect.any(Error), {
      tags: {
        feature: 'perps',
        component: 'PerpsOrderRedirect',
        action: 'financial_deposit',
        operation: 'financial_operations',
      },
      context: { name: 'PerpsOrderRedirect.depositWithOrder', data: {} },
    });
  });

  it('calls depositWithOrder and navigates to confirmation on success', async () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockResolvedValue(undefined);

    const mockReplaceAction = { type: 'REPLACE' };
    (StackActions.replace as jest.Mock).mockReturnValue(mockReplaceAction);

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(mockDepositWithOrder).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        {
          direction: 'long',
          asset: 'ETH',
          fromTokenDetails: undefined,
          source: 'asset_detail_screen',
          showPerpsHeader:
            CONFIRMATION_HEADER_CONFIG.ShowPerpsHeaderForDepositAndTrade,
        },
      );
      expect(mockDispatch).toHaveBeenCalledWith(mockReplaceAction);
    });
  });

  it('shows toast and goes back on depositWithOrder failure', async () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockRejectedValue(new Error('Order failed'));

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        mockToastOptions.accountManagement.oneClickTrade.txCreationFailed,
      );
      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  it('uses short direction from route params', async () => {
    // Arrange
    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: { direction: 'short', asset: 'BTC' },
    } as never);

    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockResolvedValue(undefined);

    const mockReplaceAction = { type: 'REPLACE' };
    (StackActions.replace as jest.Mock).mockReturnValue(mockReplaceAction);

    // Act
    render(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({
          direction: 'short',
          asset: 'BTC',
        }),
      );
    });
  });

  describe('venue-balance (Lighter) order', () => {
    const arrange = (isBottomSheetExperiment: boolean) => {
      mockOrderProvider = 'lighter';
      mockUsePerpsConnection.mockReturnValue({
        isConnected: true,
        isInitialized: true,
      } as never);
      mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
        useBottomSheet: isBottomSheetExperiment,
      });
      (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });
    };

    it('replaces with the balance order sheet in the sheet arm without a deposit', async () => {
      arrange(true);

      render(<PerpsOrderRedirect />);

      await waitFor(() => {
        expect(StackActions.replace).toHaveBeenCalledWith(
          Routes.PERPS.BALANCE_ORDER,
          expect.objectContaining({
            providerId: 'lighter',
            useBottomSheet: true,
          }),
        );
      });
      expect(startPerpsTradeSheetInteractiveTrace).toHaveBeenCalledWith(
        PERPS_EVENT_VALUE.SOURCE.ASSET_DETAIL_SCREEN,
      );
      expect(mockDepositWithOrder).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('replaces with the full-screen balance order in the screen arm', async () => {
      arrange(false);

      render(<PerpsOrderRedirect />);

      await waitFor(() => {
        expect(StackActions.replace).toHaveBeenCalledWith(
          Routes.PERPS.BALANCE_ORDER,
          expect.objectContaining({ providerId: 'lighter' }),
        );
      });
      expect(StackActions.replace).not.toHaveBeenCalledWith(
        Routes.PERPS.BALANCE_ORDER,
        expect.objectContaining({ useBottomSheet: true }),
      );
      expect(startPerpsTradeSheetInteractiveTrace).not.toHaveBeenCalled();
    });
  });

  it('forces the trade bottom sheet when the route asks for it', async () => {
    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: {
        direction: 'long',
        asset: 'ETH',
        leverage: 8,
        useBottomSheet: true,
      },
    } as never);
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
      useBottomSheet: false,
    });
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({
          leverage: 8,
          useBottomSheet: true,
          forceBottomSheet: true,
        }),
      );
    });
  });

  it('forwards stayOnCurrentScreen onto the confirmation screen', async () => {
    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: {
        direction: 'long',
        asset: 'ETH',
        leverage: 8,
        useBottomSheet: true,
        stayOnCurrentScreen: true,
      },
    } as never);
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
      useBottomSheet: false,
    });
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({
          stayOnCurrentScreen: true,
        }),
      );
    });
  });

  it('forwards the treatment assignment from Token Details', async () => {
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
      useBottomSheet: true,
    });
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({
          useBottomSheet: true,
          forceBottomSheet: true,
        }),
      );
    });
    expect(startPerpsTradeSheetInteractiveTrace).toHaveBeenCalledWith(
      PERPS_EVENT_VALUE.SOURCE.ASSET_DETAIL_SCREEN,
    );
  });

  it('forwards a caller source instead of the asset-detail default', async () => {
    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: {
        direction: 'long',
        asset: 'xyz:TSLA',
        source: 'trader_feed',
        useBottomSheet: true,
      },
    } as never);
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({
          asset: 'xyz:TSLA',
          source: 'trader_feed',
        }),
      );
    });
    expect(startPerpsTradeSheetInteractiveTrace).toHaveBeenCalledWith(
      'trader_feed',
    );
  });

  it('forwards the copy-trade origin onto the confirmation screen', async () => {
    const copyTradeOrigin = { commentId: 'comment-1', asset: 'BTC' };
    mockUseRoute.mockReturnValue({
      key: 'test',
      name: 'PerpsOrderRedirect',
      params: {
        direction: 'long',
        asset: 'BTC',
        source: 'trader_feed',
        useBottomSheet: true,
        copyTradeOrigin,
      },
    } as never);
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.objectContaining({ copyTradeOrigin }),
      );
    });
  });

  it('omits the copy-trade origin when the route has none', async () => {
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(StackActions.replace).toHaveBeenCalledWith(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        expect.not.objectContaining({ copyTradeOrigin: expect.anything() }),
      );
    });
  });

  it('dismisses a sheet entry when the Perps connection never becomes ready', () => {
    jest.useFakeTimers();
    try {
      mockUseRoute.mockReturnValue({
        key: 'test',
        name: 'PerpsOrderRedirect',
        params: {
          direction: 'long',
          asset: 'ETH',
          useBottomSheet: true,
        },
      } as never);
      mockUsePerpsConnection.mockReturnValue({
        isConnected: false,
        isInitialized: false,
      } as never);

      render(<PerpsOrderRedirect />);

      act(() => {
        jest.advanceTimersByTime(15_000);
      });

      expect(mockShowToast).toHaveBeenCalledWith(
        mockToastOptions.accountManagement.oneClickTrade.txCreationFailed,
      );
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockDepositWithOrder).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('ends the Trade sheet interactive span when depositWithOrder fails under treatment', async () => {
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);
    mockUsePerpsScreenVsBottomSheetAbTest.mockReturnValue({
      useBottomSheet: true,
    });
    mockDepositWithOrder.mockRejectedValue(new Error('Failed to create order'));

    render(<PerpsOrderRedirect />);

    await waitFor(() => {
      expect(failPerpsTradeSheetInteractiveTrace).toHaveBeenCalledWith(
        'transaction_creation_failed',
      );
    });
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('does not call depositWithOrder twice on re-render', async () => {
    // Arrange
    mockUsePerpsConnection.mockReturnValue({
      isConnected: true,
      isInitialized: true,
    } as never);

    mockDepositWithOrder.mockResolvedValue(undefined);
    (StackActions.replace as jest.Mock).mockReturnValue({ type: 'REPLACE' });

    // Act
    const { rerender } = render(<PerpsOrderRedirect />);
    rerender(<PerpsOrderRedirect />);

    // Assert
    await waitFor(() => {
      expect(mockDepositWithOrder).toHaveBeenCalledTimes(1);
    });
  });
});
