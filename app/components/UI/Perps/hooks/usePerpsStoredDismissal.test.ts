import { act, renderHook, waitFor } from '@testing-library/react-native';
import StorageWrapper from '../../../../store/storage-wrapper';
import { usePerpsStoredDismissal } from './usePerpsStoredDismissal';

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
const STORAGE_KEY = 'dismissed:eth';

describe('usePerpsStoredDismissal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    mockSetItem.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows when nothing is stored', async () => {
    mockGetItem.mockResolvedValue(null);

    const { result } = renderHook(() => usePerpsStoredDismissal(STORAGE_KEY));

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
    expect(mockGetItem).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('stays hidden without a re-show period, however old the dismissal', async () => {
    mockGetItem.mockResolvedValue(String(NOW - 365 * 24 * 60 * 60 * 1000));

    const { result } = renderHook(() => usePerpsStoredDismissal(STORAGE_KEY));

    await act(async () => {
      await mockGetItem.mock.results[0].value;
    });
    expect(result.current.isDismissed).toBe(true);
  });

  it('shows when the stored value is not a dismissal time', async () => {
    mockGetItem.mockResolvedValue('true');

    const { result } = renderHook(() => usePerpsStoredDismissal(STORAGE_KEY));

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('shows again once the re-show period has passed', async () => {
    mockGetItem.mockResolvedValue(String(NOW - 1000));

    const { result } = renderHook(() =>
      usePerpsStoredDismissal(STORAGE_KEY, 1000),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('stores the dismissal time and hides on dismiss', async () => {
    mockGetItem.mockResolvedValue(null);
    const { result } = renderHook(() => usePerpsStoredDismissal(STORAGE_KEY));
    await waitFor(() => expect(result.current.isDismissed).toBe(false));

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.isDismissed).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith(STORAGE_KEY, String(NOW));
  });

  it('shows when storage cannot be read', async () => {
    mockGetItem.mockRejectedValue(new Error('storage unavailable'));

    const { result } = renderHook(() => usePerpsStoredDismissal(STORAGE_KEY));

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('stays hidden without a storage key', () => {
    const { result } = renderHook(() => usePerpsStoredDismissal(undefined));

    expect(result.current.isDismissed).toBe(true);
    expect(mockGetItem).not.toHaveBeenCalled();
  });
});
