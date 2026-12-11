import { act, renderHook, waitFor } from '@testing-library/react-native';
import StorageWrapper from '../../../../store/storage-wrapper';
import { perpsOtherExchangePositionBannerDismissedKey } from '../../../../constants/storage';
import { OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS } from '../constants/perpsConfig';
import { useOtherExchangePositionBannerDismissal } from './useOtherExchangePositionBannerDismissal';

jest.mock('../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
  },
}));

const mockGetItem = jest.mocked(StorageWrapper.getItem);
const mockSetItem = jest.mocked(StorageWrapper.setItem);

const NOW = 1_800_000_000_000;
const storageKey = perpsOtherExchangePositionBannerDismissedKey(
  'hyperliquid',
  'btc',
);
const params = { providerId: 'hyperliquid', marketKey: 'btc' };

describe('useOtherExchangePositionBannerDismissal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    mockSetItem.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the banner when it was never dismissed', async () => {
    mockGetItem.mockResolvedValue(null);

    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal(params),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
    expect(mockGetItem).toHaveBeenCalledWith(storageKey);
  });

  it('hides the banner while the stored dismissal is newer than the re-show period', async () => {
    mockGetItem.mockResolvedValue(
      String(NOW - OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS + 1),
    );

    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal(params),
    );

    await act(async () => {
      await mockGetItem.mock.results[0].value;
    });
    expect(result.current.isDismissed).toBe(true);
  });

  it('shows the banner again once the re-show period has passed', async () => {
    mockGetItem.mockResolvedValue(
      String(NOW - OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS),
    );

    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal(params),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('stores the dismissal time and hides the banner on dismiss', async () => {
    mockGetItem.mockResolvedValue(null);
    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal(params),
    );
    await waitFor(() => expect(result.current.isDismissed).toBe(false));

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.isDismissed).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith(storageKey, String(NOW));
  });

  it('shows the banner when storage cannot be read', async () => {
    mockGetItem.mockRejectedValue(new Error('storage unavailable'));

    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal(params),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('treats the banner as hidden without a market key', () => {
    const { result } = renderHook(() =>
      useOtherExchangePositionBannerDismissal({
        providerId: 'hyperliquid',
        marketKey: undefined,
      }),
    );

    expect(result.current.isDismissed).toBe(true);
    expect(mockGetItem).not.toHaveBeenCalled();
  });
});
