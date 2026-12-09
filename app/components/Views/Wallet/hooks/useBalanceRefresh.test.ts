import { renderHook, act } from '@testing-library/react-native';
import { useBalanceRefresh } from './useBalanceRefresh';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';

let mockPopularEvmNetworks: string[] = ['0x1', '0x89'];

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector) => selector()),
}));

jest.mock('../../../hooks/useNetworkEnablement/useNetworkEnablement', () => ({
  useNetworkEnablement: () => ({
    popularEvmNetworks: mockPopularEvmNetworks,
  }),
}));

jest.mock('../../../../selectors/preferencesController', () => ({
  selectUseNftDetection: jest.fn(() => true),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    AssetsController: {
      getAssets: jest.fn(() => Promise.resolve()),
    },
    NftDetectionController: {
      detectNfts: jest.fn(() => Promise.resolve()),
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

describe('useBalanceRefresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPopularEvmNetworks = ['0x1', '0x89'];
    const { selectUseNftDetection } = jest.requireMock(
      '../../../../selectors/preferencesController',
    );
    (selectUseNftDetection as jest.Mock).mockReturnValue(true);
    (Engine.context.AssetsController.getAssets as jest.Mock).mockResolvedValue(
      undefined,
    );
    (
      Engine.context.NftDetectionController.detectNfts as jest.Mock
    ).mockResolvedValue(undefined);
  });

  it('returns refreshBalance, handleRefresh, and refreshing', () => {
    const { result } = renderHook(() => useBalanceRefresh());

    expect(result.current.refreshBalance).toBeDefined();
    expect(result.current.handleRefresh).toBeDefined();
    expect(result.current.refreshing).toBe(false);
  });

  it('sets refreshing to true during handleRefresh and false after', async () => {
    const { result } = renderHook(() => useBalanceRefresh());

    expect(result.current.refreshing).toBe(false);

    await act(async () => {
      await result.current.handleRefresh();
    });

    expect(result.current.refreshing).toBe(false);
  });

  it('does not call AssetsController.getAssets', async () => {
    const { result } = renderHook(() => useBalanceRefresh());

    await act(async () => {
      await result.current.refreshBalance();
    });

    expect(Engine.context.AssetsController.getAssets).not.toHaveBeenCalled();
  });

  describe('NftDetectionController', () => {
    it('calls detectNfts with popular chain IDs and firstPageOnly', async () => {
      const { result } = renderHook(() => useBalanceRefresh());

      await act(async () => {
        await result.current.refreshBalance();
      });

      expect(
        Engine.context.NftDetectionController.detectNfts,
      ).toHaveBeenCalledWith(['0x1', '0x89'], { firstPageOnly: true });
    });

    it('does not call detectNfts when user has disabled NFT detection in settings', async () => {
      const { selectUseNftDetection } = jest.requireMock(
        '../../../../selectors/preferencesController',
      );
      (selectUseNftDetection as jest.Mock).mockReturnValue(false);

      const { result } = renderHook(() => useBalanceRefresh());

      await act(async () => {
        await result.current.refreshBalance();
      });

      expect(
        Engine.context.NftDetectionController.detectNfts,
      ).not.toHaveBeenCalled();
    });
  });

  it('does not log errors when individual refresh promises reject', async () => {
    const mockError = new Error('Refresh failed');
    (
      Engine.context.NftDetectionController.detectNfts as jest.Mock
    ).mockRejectedValueOnce(mockError);

    const { result } = renderHook(() => useBalanceRefresh());

    await act(async () => {
      await result.current.refreshBalance();
    });

    // Promise.allSettled swallows individual rejections, so no error should be logged
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('logs timeout as non-error without emitting error events', async () => {
    jest.useFakeTimers();

    (
      Engine.context.NftDetectionController.detectNfts as jest.Mock
    ).mockImplementation(
      () =>
        new Promise(() => {
          // eslint-disable-next-line @typescript-eslint/no-empty-function
        }),
    );

    const { result } = renderHook(() => useBalanceRefresh());

    const refreshPromise = act(async () => {
      await result.current.refreshBalance();
    });

    jest.advanceTimersByTime(5000);

    await refreshPromise;

    expect(Logger.log).toHaveBeenCalledWith('Balance refresh timed out');
    expect(Logger.error).not.toHaveBeenCalled();

    jest.useRealTimers();
  });

  it('logs unexpected refresh exceptions as errors', async () => {
    const unexpectedError = new Error('Unexpected refresh failure');
    (
      Engine.context.NftDetectionController.detectNfts as jest.Mock
    ).mockImplementationOnce(() => {
      throw unexpectedError;
    });

    const { result } = renderHook(() => useBalanceRefresh());

    await act(async () => {
      await result.current.refreshBalance();
    });

    expect(Logger.error).toHaveBeenCalledWith(
      unexpectedError,
      'Error refreshing balance',
    );
  });
});
