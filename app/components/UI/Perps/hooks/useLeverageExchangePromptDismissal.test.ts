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
const storageKey = perpsLeverageExchangePromptDismissedKey('btc');

describe('useLeverageExchangePromptDismissal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetItem.mockResolvedValue(undefined);
  });

  it('shows the prompt when it was never dismissed', async () => {
    mockGetItem.mockResolvedValue(null);

    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
    expect(mockGetItem).toHaveBeenCalledWith(storageKey);
  });

  it('keeps the prompt hidden once dismissed for that market', async () => {
    mockGetItem.mockResolvedValue('true');

    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );

    await waitFor(() => expect(mockGetItem).toHaveBeenCalled());
    expect(result.current.isDismissed).toBe(true);
  });

  it('stores the dismissal and hides the prompt on dismiss', async () => {
    mockGetItem.mockResolvedValue(null);
    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );
    await waitFor(() => expect(result.current.isDismissed).toBe(false));

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.isDismissed).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith(storageKey, 'true');
  });

  it('shows the prompt when storage cannot be read', async () => {
    mockGetItem.mockRejectedValue(new Error('read failed'));

    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal('btc'),
    );

    await waitFor(() => expect(result.current.isDismissed).toBe(false));
  });

  it('treats the prompt as hidden without a market key', () => {
    const { result } = renderHook(() =>
      useLeverageExchangePromptDismissal(undefined),
    );

    expect(result.current.isDismissed).toBe(true);
    expect(mockGetItem).not.toHaveBeenCalled();
  });
});
