import { act, renderHook, waitFor } from '@testing-library/react-native';
import StorageWrapper from '../../../../store/storage-wrapper';
import { perpsLeverageExchangePromptDismissedKey } from '../../../../constants/storage';
import { useLeverageExchangePromptDismissal } from './useLeverageExchangePromptDismissal';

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
const storageKey = perpsLeverageExchangePromptDismissedKey('btc');

describe('useLeverageExchangePromptDismissal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    mockSetItem.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the prompt when it was never dismissed for that market', async () => {
    mockGetItem.mockResolvedValue(null);

    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
    expect(mockGetItem).toHaveBeenCalledWith(storageKey);
  });

  it('keeps the prompt hidden for good once dismissed', async () => {
    mockGetItem.mockResolvedValue(String(NOW - 365 * 24 * 60 * 60 * 1000));

    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );

    await act(async () => {
      await mockGetItem.mock.results[0].value;
    });
    expect(result.current.isDismissed).toBe(true);
  });

  it('stores the dismissal under the market key', async () => {
    mockGetItem.mockResolvedValue(null);
    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );
    await waitFor(() => expect(result.current.isDismissed).toBe(false));

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.isDismissed).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith(storageKey, String(NOW));
  });

  it('treats the prompt as hidden without a market key', () => {
    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal(undefined),
    );

    expect(result.current.isDismissed).toBe(true);
    expect(mockGetItem).not.toHaveBeenCalled();
  });
});
