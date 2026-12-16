import { renderHook, act } from '@testing-library/react-hooks';
import { ToastSeverity } from '@metamask/design-system-react-native';
import { usePerpsTPSLUpdate } from './usePerpsTPSLUpdate';
import { usePerpsTrading } from './usePerpsTrading';
import usePerpsToasts from './usePerpsToasts';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import { PerpsCacheInvalidator } from '../services/PerpsCacheInvalidator';
import { endPerpsCufTrace } from '../utils/perpsCufTrace';
import { PERPS_CUF_TAG, PERPS_CUF_END_REASON } from '../constants/perpsCufTags';
import {
  PERPS_ERROR_CODES,
  type OrderResult,
  type Position,
} from '@metamask/perps-controller';
jest.mock('./usePerpsTrading');
jest.mock('../services/PerpsCacheInvalidator', () => ({
  PerpsCacheInvalidator: { invalidate: jest.fn() },
}));
jest.mock('../utils/perpsCufTrace', () => ({
  ...jest.requireActual('../utils/perpsCufTrace'),
  startPerpsCufTrace: jest.fn(() => 'tpsl-cuf-op'),
  endPerpsCufTrace: jest.fn(),
  endPerpsCufRequestAfter: jest.fn(),
  watchPerpsCufTpSlChanged: jest.fn(),
  acceptPerpsCufRequest: jest.fn(),
}));
jest.mock('./usePerpsToasts');
jest.mock('../providers/PerpsStreamManager');
jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn((key) => key),
}));
jest.mock('../../../../util/haptics');

interface MockToast {
  title?: string;
}

const getToastLabel = (toast: MockToast): string => toast.title ?? 'unknown';

const mockGuardWatchOnly = jest.fn(() => false);
jest.mock('../../../hooks/useWatchOnlyGuard', () => ({
  useWatchOnlyGuard: () => ({ guard: mockGuardWatchOnly }),
}));

describe('usePerpsTPSLUpdate', () => {
  const mockUpdatePositionTPSL = jest.fn();
  const mockShowToast = jest.fn();
  const mockUpdatePositionTPSLOptimistic = jest.fn();

  const mockStream = {
    positions: {
      updatePositionTPSLOptimistic: mockUpdatePositionTPSLOptimistic,
    },
  };

  const mockPerpsToastOptions = {
    positionManagement: {
      closePosition: {
        positionAlreadyClosed: {
          severity: ToastSeverity.Default,
          title: 'perps.close_position.already_closed',
        },
      },
      tpsl: {
        updateTPSLInProgress: {
          severity: ToastSeverity.Default,
          hapticsType: 'warning',
          hasNoTimeout: false,
          title: 'perps.position.tpsl.update_in_progress',
        },
        updateTPSLSuccess: {
          severity: ToastSeverity.Success,
          hapticsType: 'success',
          hasNoTimeout: false,
          title: 'perps.position.tpsl.update_success',
        },
        updateTPSLError: jest.fn((error?: string | null) => ({
          severity: ToastSeverity.Danger,
          hapticsType: 'error',
          hasNoTimeout: false,
          title: 'perps.position.tpsl.update_failed',
          description: error || 'perps.errors.unknown',
        })),
      },
    },
  };

  const createMockPosition = (overrides = {}): Position => ({
    symbol: 'ETH',
    size: '1.5',
    entryPrice: '3000',
    positionValue: '4500',
    unrealizedPnl: '100',
    marginUsed: '450',
    leverage: {
      type: 'cross' as const,
      value: 10,
    },
    liquidationPrice: '2700',
    maxLeverage: 50,
    returnOnEquity: '0.22',
    cumulativeFunding: {
      allTime: '5',
      sinceOpen: '2',
      sinceChange: '1',
    },
    takeProfitCount: 0,
    stopLossCount: 0,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (usePerpsTrading as jest.Mock).mockReturnValue({
      updatePositionTPSL: mockUpdatePositionTPSL,
    });

    (usePerpsToasts as jest.Mock).mockReturnValue({
      showToast: mockShowToast,
      PerpsToastOptions: mockPerpsToastOptions,
    });

    (usePerpsStream as jest.Mock).mockReturnValue(mockStream);
  });

  const renderHookWithToast = (options = {}) =>
    renderHook(() => usePerpsTPSLUpdate(options));

  it('refuses a watch-only account without updating TP/SL', async () => {
    mockGuardWatchOnly.mockReturnValueOnce(true);
    const { result } = renderHookWithToast();

    let outcome: { success: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.handleUpdateTPSL(
        createMockPosition(),
        '3300',
        '2700',
      );
    });

    expect(outcome).toEqual({ success: false });
    expect(mockUpdatePositionTPSL).not.toHaveBeenCalled();
  });

  it('should call updatePositionTPSL with correct parameters', async () => {
    const { result } = renderHookWithToast();
    const position = createMockPosition();
    const takeProfitPrice = '3300';
    const stopLossPrice = '2700';

    mockUpdatePositionTPSL.mockResolvedValue({ success: true });

    await act(async () => {
      await result.current.handleUpdateTPSL(
        position,
        takeProfitPrice,
        stopLossPrice,
      );
    });

    expect(mockUpdatePositionTPSL).toHaveBeenCalledWith({
      symbol: 'ETH',
      takeProfitPrice,
      stopLossPrice,
      trackingData: undefined,
      position,
      expectedPosition: { size: '1.5', entryPrice: '3000' },
    });
  });

  it('preserves the displayed short position and provider when the position changes during submission', async () => {
    const onSuccess = jest.fn();
    const { result } = renderHookWithToast({ onSuccess });
    const position = {
      ...createMockPosition({ size: '-1.5' }),
      providerId: 'lighter' as const,
    };
    const error = PERPS_ERROR_CODES.TPSL_UPDATE_FAILED;
    mockUpdatePositionTPSL.mockImplementation(async () => {
      position.size = '-2';
      position.entryPrice = '3100';
      return { success: false, error };
    });

    let updateResult: { success: boolean } | undefined;
    await act(async () => {
      updateResult = await result.current.handleUpdateTPSL(
        position,
        '2700',
        '3300',
      );
    });

    expect(mockUpdatePositionTPSL).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'lighter',
        expectedPosition: { size: '-1.5', entryPrice: '3000' },
      }),
    );
    expect(updateResult).toEqual({ success: false });
    expect(mockUpdatePositionTPSLOptimistic).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
    ).toHaveBeenCalledWith('perps.errors.tpslUpdateFailed');
  });

  it.each(['response', 'exception'] as const)(
    'translates a lifecycle-stale %s for error feedback',
    async (failurePath) => {
      const onError = jest.fn();
      const { result } = renderHookWithToast({ onError });
      if (failurePath === 'response') {
        mockUpdatePositionTPSL.mockResolvedValue({
          success: false,
          error: PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
        });
      } else {
        mockUpdatePositionTPSL.mockRejectedValue(
          new Error(PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE),
        );
      }

      await act(async () => {
        await result.current.handleUpdateTPSL(
          createMockPosition(),
          '3300',
          '2700',
        );
      });

      expect(
        mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
      ).toHaveBeenCalledWith('perps.errors.clientReinitializing');
      expect(onError).toHaveBeenCalledWith('perps.errors.clientReinitializing');
      expect(mockUpdatePositionTPSLOptimistic).not.toHaveBeenCalled();
    },
  );

  it('should show success toast and call onSuccess callback', async () => {
    const onSuccess = jest.fn();
    const { result } = renderHookWithToast({ onSuccess });
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({ success: true });

    await act(async () => {
      await result.current.handleUpdateTPSL(position, '3300', '2700');
    });

    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLSuccess,
    );
    expect(onSuccess).toHaveBeenCalled();
  });

  it('passes the translated post-only network-upgrade message to onError', async () => {
    // Arrange
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onError });
    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: PERPS_ERROR_CODES.ORDER_POST_ONLY_WINDOW,
    });

    // Act
    await act(async () => {
      await result.current.handleUpdateTPSL(
        createMockPosition(),
        '3300',
        '2700',
      );
    });

    // Assert
    expect(onError).toHaveBeenCalledWith('perps.errors.postOnlyWindow');
  });

  it('should show error toast on API failure response', async () => {
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onError });
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: 'Network error',
      errorCode: PERPS_ERROR_CODES.NETWORK_ERROR,
    });

    await act(async () => {
      await result.current.handleUpdateTPSL(position, '3300', '2700');
    });

    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
    ).toHaveBeenCalledWith('perps.errors.networkErrorSimple');
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError(
        'perps.errors.networkErrorSimple',
      ),
    );
    expect(onError).toHaveBeenCalledWith('perps.errors.networkErrorSimple');
  });

  it('shows already-closed toast when the TP/SL result has a POSITION_NOT_FOUND errorCode', async () => {
    const onSuccess = jest.fn();
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onSuccess, onError });
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: 'Position is no longer available',
      errorCode: PERPS_ERROR_CODES.POSITION_NOT_FOUND,
    } satisfies OrderResult);

    let updateResult: { success: boolean } | undefined;
    await act(async () => {
      updateResult = await result.current.handleUpdateTPSL(
        position,
        '3300',
        '2700',
      );
    });

    expect(updateResult).toEqual({ success: false });
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.closePosition
        .positionAlreadyClosed,
    );
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith('positions');
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith(
      'accountState',
    );
    expect(endPerpsCufTrace).toHaveBeenCalledWith({
      id: 'tpsl-cuf-op',
      data: {
        [PERPS_CUF_TAG.SUCCESS]: false,
        [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.ALREADY_CLOSED,
      },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('shows already-closed toast when TP/SL update returns POSITION_NOT_FOUND', async () => {
    const onSuccess = jest.fn();
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onSuccess, onError });
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: PERPS_ERROR_CODES.POSITION_NOT_FOUND,
    });

    let updateResult: { success: boolean } | undefined;
    await act(async () => {
      updateResult = await result.current.handleUpdateTPSL(
        position,
        '3300',
        '2700',
      );
    });

    expect(updateResult).toEqual({ success: false });
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.closePosition
        .positionAlreadyClosed,
    );
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith('positions');
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith(
      'accountState',
    );
    expect(endPerpsCufTrace).toHaveBeenCalledTimes(1);
    expect(endPerpsCufTrace).toHaveBeenCalledWith({
      id: 'tpsl-cuf-op',
      data: {
        [PERPS_CUF_TAG.SUCCESS]: false,
        [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.ALREADY_CLOSED,
      },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('shows already-closed toast when TP/SL update throws POSITION_NOT_FOUND', async () => {
    const onSuccess = jest.fn();
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onSuccess, onError });
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockRejectedValue(
      new Error(PERPS_ERROR_CODES.POSITION_NOT_FOUND),
    );

    let updateResult: { success: boolean } | undefined;
    await act(async () => {
      updateResult = await result.current.handleUpdateTPSL(
        position,
        '3300',
        '2700',
      );
    });

    expect(updateResult).toEqual({ success: false });
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.closePosition
        .positionAlreadyClosed,
    );
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith('positions');
    expect(PerpsCacheInvalidator.invalidate).toHaveBeenCalledWith(
      'accountState',
    );
    expect(endPerpsCufTrace).toHaveBeenCalledTimes(1);
    expect(endPerpsCufTrace).toHaveBeenCalledWith({
      id: 'tpsl-cuf-op',
      data: {
        [PERPS_CUF_TAG.SUCCESS]: false,
        [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.ALREADY_CLOSED,
      },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('uses retryable copy for an unclassified exception', async () => {
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onError });
    const position = createMockPosition();
    const error = new Error('Network error');

    mockUpdatePositionTPSL.mockRejectedValue(error);

    await act(async () => {
      await result.current.handleUpdateTPSL(position, '3300', '2700');
    });

    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
    ).toHaveBeenCalledWith('perps.errors.unknownError');
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError(
        'perps.errors.unknownError',
      ),
    );
    expect(onError).toHaveBeenCalledWith('perps.errors.unknownError');
  });

  it('translates a provider-tagged TP/SL failure from its error code', async () => {
    const diagnostic =
      'Hyperliquid signer 0xabc returned an internal stack trace';
    const onError = jest.fn();
    const { result } = renderHookWithToast({ onError });

    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: diagnostic,
      errorCode: PERPS_ERROR_CODES.TPSL_UPDATE_FAILED,
      errorDetails: {
        code: PERPS_ERROR_CODES.TPSL_UPDATE_FAILED,
        provider: 'hyperliquid',
      },
    });

    await act(async () => {
      await result.current.handleUpdateTPSL(
        createMockPosition(),
        '3300',
        '2700',
      );
    });

    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
    ).toHaveBeenCalledWith('perps.errors.tpslUpdateFailed');
    expect(onError).toHaveBeenCalledWith('perps.errors.tpslUpdateFailed');
    expect(onError).not.toHaveBeenCalledWith(diagnostic);
  });

  it('should handle undefined TP/SL prices', async () => {
    const { result } = renderHookWithToast();
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({ success: true });

    await act(async () => {
      await result.current.handleUpdateTPSL(position, undefined, undefined);
    });

    expect(mockUpdatePositionTPSL).toHaveBeenCalledWith({
      symbol: 'ETH',
      takeProfitPrice: undefined,
      stopLossPrice: undefined,
      trackingData: undefined,
      position,
      expectedPosition: { size: '1.5', entryPrice: '3000' },
    });
  });

  it('should handle error without message', async () => {
    const { result } = renderHookWithToast();
    const position = createMockPosition();

    mockUpdatePositionTPSL.mockResolvedValue({
      success: false,
      error: null,
    });

    await act(async () => {
      await result.current.handleUpdateTPSL(position, '3300', '2700');
    });

    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError,
    ).toHaveBeenCalledWith('perps.errors.unknownError');
    expect(mockShowToast).toHaveBeenCalledWith(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError(
        'perps.errors.unknownError',
      ),
    );
  });

  it('uses toast configurations with correct haptics types', () => {
    // Verify success toast has correct haptics type
    expect(
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLSuccess
        .hapticsType,
    ).toBe('success');

    // Verify error toast has correct haptics type
    const errorToast =
      mockPerpsToastOptions.positionManagement.tpsl.updateTPSLError(
        'test error',
      );
    expect(errorToast.hapticsType).toBe('error');
  });

  describe('optimistic updates', () => {
    it('applies optimistic update to position cache on successful API response', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition();
      const takeProfitPrice = '3300';
      const stopLossPrice = '2700';

      mockUpdatePositionTPSL.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.handleUpdateTPSL(
          position,
          takeProfitPrice,
          stopLossPrice,
        );
      });

      expect(mockUpdatePositionTPSLOptimistic).toHaveBeenCalledWith(
        'ETH',
        takeProfitPrice,
        stopLossPrice,
        position.providerId,
      );
    });

    it('applies optimistic update with undefined take profit price', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition();
      const stopLossPrice = '2700';

      mockUpdatePositionTPSL.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.handleUpdateTPSL(
          position,
          undefined,
          stopLossPrice,
        );
      });

      expect(mockUpdatePositionTPSLOptimistic).toHaveBeenCalledWith(
        'ETH',
        undefined,
        stopLossPrice,
        position.providerId,
      );
    });

    it('applies optimistic update with undefined stop loss price', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition();
      const takeProfitPrice = '3300';

      mockUpdatePositionTPSL.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.handleUpdateTPSL(
          position,
          takeProfitPrice,
          undefined,
        );
      });

      expect(mockUpdatePositionTPSLOptimistic).toHaveBeenCalledWith(
        'ETH',
        takeProfitPrice,
        undefined,
        position.providerId,
      );
    });

    it('applies optimistic update with both TP/SL undefined (removing both)', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition({
        takeProfitPrice: '3500',
        stopLossPrice: '2500',
      });

      mockUpdatePositionTPSL.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.handleUpdateTPSL(position, undefined, undefined);
      });

      expect(mockUpdatePositionTPSLOptimistic).toHaveBeenCalledWith(
        'ETH',
        undefined,
        undefined,
        position.providerId,
      );
    });

    it('does not apply optimistic update on API failure response', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition();

      mockUpdatePositionTPSL.mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      await act(async () => {
        await result.current.handleUpdateTPSL(position, '3300', '2700');
      });

      expect(mockUpdatePositionTPSLOptimistic).not.toHaveBeenCalled();
    });

    it('does not apply optimistic update on exception', async () => {
      const { result } = renderHookWithToast();
      const position = createMockPosition();
      const error = new Error('Network error');

      mockUpdatePositionTPSL.mockRejectedValue(error);

      await act(async () => {
        await result.current.handleUpdateTPSL(position, '3300', '2700');
      });

      expect(mockUpdatePositionTPSLOptimistic).not.toHaveBeenCalled();
    });

    it('applies optimistic update before showing success toast', async () => {
      const callOrder: string[] = [];

      mockUpdatePositionTPSLOptimistic.mockImplementation(() => {
        callOrder.push('optimistic');
      });
      mockShowToast.mockImplementation((toast: MockToast) => {
        callOrder.push(getToastLabel(toast));
      });

      const { result } = renderHookWithToast();
      const position = createMockPosition();

      mockUpdatePositionTPSL.mockResolvedValue({ success: true });

      await act(async () => {
        await result.current.handleUpdateTPSL(position, '3300', '2700');
      });

      expect(callOrder).toEqual([
        'perps.position.tpsl.update_in_progress',
        'optimistic',
        'perps.position.tpsl.update_success',
      ]);
    });
  });

  describe('pending toast', () => {
    it('shows the pending toast before the update request is sent', async () => {
      // Arrange
      const callOrder: string[] = [];
      mockShowToast.mockImplementation((toast: MockToast) => {
        callOrder.push(getToastLabel(toast));
      });
      mockUpdatePositionTPSL.mockImplementation(() => {
        callOrder.push('request');
        return Promise.resolve({ success: true });
      });
      const { result } = renderHookWithToast();
      const position = createMockPosition();

      // Act
      await act(async () => {
        await result.current.handleUpdateTPSL(position, '3300', '2700');
      });

      // Assert
      expect(callOrder[0]).toBe('perps.position.tpsl.update_in_progress');
      expect(callOrder[1]).toBe('request');
      expect(mockShowToast).toHaveBeenNthCalledWith(
        1,
        mockPerpsToastOptions.positionManagement.tpsl.updateTPSLInProgress,
      );
    });

    it('replaces the pending toast with the error toast when the update fails', async () => {
      // Arrange
      mockUpdatePositionTPSL.mockResolvedValue({
        success: false,
        error: 'Network error',
      });
      const { result } = renderHookWithToast();
      const position = createMockPosition();

      // Act
      await act(async () => {
        await result.current.handleUpdateTPSL(position, '3300', '2700');
      });

      // Assert
      expect(mockShowToast).toHaveBeenCalledTimes(2);
      expect(mockShowToast).toHaveBeenNthCalledWith(
        1,
        mockPerpsToastOptions.positionManagement.tpsl.updateTPSLInProgress,
      );
      expect(getToastLabel(mockShowToast.mock.calls[1][0])).toBe(
        'perps.position.tpsl.update_failed',
      );
    });

    it('shows the pending toast with the in-progress spinner styling', () => {
      // Arrange
      const { updateTPSLInProgress } =
        mockPerpsToastOptions.positionManagement.tpsl;

      // Act
      const { title } = updateTPSLInProgress;

      // Assert
      expect(title).toBe('perps.position.tpsl.update_in_progress');
      expect(updateTPSLInProgress.hapticsType).toBe('warning');
    });
  });

  describe('concurrent updates', () => {
    const deferUpdate = (): ((value: OrderResult) => void) => {
      let resolve: (value: OrderResult) => void = () => undefined;
      mockUpdatePositionTPSL.mockImplementationOnce(
        async () =>
          new Promise<OrderResult>((res) => {
            resolve = res;
          }),
      );
      return (value: OrderResult) => resolve(value);
    };

    it('refuses a second update for the same position while the first is pending', async () => {
      const resolveFirst = deferUpdate();
      const { result } = renderHookWithToast();
      const position = createMockPosition({ providerId: 'hyperliquid' });

      let firstUpdate: Promise<{ success: boolean }> | undefined;
      let secondOutcome: { success: boolean } | undefined;
      await act(async () => {
        firstUpdate = result.current.handleUpdateTPSL(position, '3300', '2700');
        secondOutcome = await result.current.handleUpdateTPSL(
          position,
          '3400',
          '2600',
        );
      });

      expect(secondOutcome).toEqual({ success: false });
      expect(mockUpdatePositionTPSL).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenLastCalledWith(
        mockPerpsToastOptions.positionManagement.tpsl.updateTPSLInProgress,
      );

      await act(async () => {
        resolveFirst({ success: true });
        await firstUpdate;
      });
    });

    it('allows a new update for the position once the previous one settles', async () => {
      const resolveFirst = deferUpdate();
      const { result } = renderHookWithToast();
      const position = createMockPosition({ providerId: 'hyperliquid' });

      await act(async () => {
        const firstUpdate = result.current.handleUpdateTPSL(
          position,
          '3300',
          '2700',
        );
        resolveFirst({ success: false, error: 'rejected' });
        await firstUpdate;
      });
      mockUpdatePositionTPSL.mockResolvedValueOnce({ success: true });
      let secondOutcome: { success: boolean } | undefined;
      await act(async () => {
        secondOutcome = await result.current.handleUpdateTPSL(
          position,
          '3400',
          '2600',
        );
      });

      expect(secondOutcome).toEqual({ success: true });
      expect(mockUpdatePositionTPSL).toHaveBeenCalledTimes(2);
    });

    it('allows a concurrent update for the same symbol on another provider', async () => {
      const resolveFirst = deferUpdate();
      mockUpdatePositionTPSL.mockResolvedValueOnce({ success: true });
      const { result } = renderHookWithToast();

      let firstUpdate: Promise<{ success: boolean }> | undefined;
      await act(async () => {
        firstUpdate = result.current.handleUpdateTPSL(
          createMockPosition({ providerId: 'hyperliquid' }),
          '3300',
          '2700',
        );
        await result.current.handleUpdateTPSL(
          createMockPosition({ providerId: 'lighter' }),
          '3300',
          '2700',
        );
      });

      expect(mockUpdatePositionTPSL).toHaveBeenCalledTimes(2);
      expect(mockUpdatePositionTPSL).toHaveBeenLastCalledWith(
        expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
      );

      await act(async () => {
        resolveFirst({ success: true });
        await firstUpdate;
      });
    });
  });
});
