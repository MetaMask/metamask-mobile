import { act, renderHook } from '@testing-library/react-hooks';
import { usePerpsTopOfBook } from './usePerpsTopOfBook';
import { usePerpsStream } from '../../providers/PerpsStreamManager';

jest.mock('../../providers/PerpsStreamManager');

type TopOfBookCallback = (data: {
  bestBid: string;
  bestAsk: string;
  spread?: string;
}) => void;

interface SubscribeToSymbolParams {
  symbol: string;
  callback: TopOfBookCallback;
  throttleMs?: number;
}

describe('usePerpsTopOfBook', () => {
  const mockUnsubscribe = jest.fn();
  const mockSubscribeToSymbol = jest.fn<() => void, [SubscribeToSymbolParams]>(
    () => mockUnsubscribe,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (usePerpsStream as jest.Mock).mockReturnValue({
      topOfBook: {
        subscribeToSymbol: mockSubscribeToSymbol,
      },
    });
  });

  it('subscribes to top of book for provided symbol', () => {
    const symbol = 'BTC';

    renderHook(() => usePerpsTopOfBook({ symbol }));

    expect(mockSubscribeToSymbol).toHaveBeenCalledWith({
      symbol,
      callback: expect.any(Function),
    });
  });

  it('returns undefined initially', () => {
    const { result } = renderHook(() => usePerpsTopOfBook({ symbol: 'BTC' }));

    expect(result.current).toBeUndefined();
  });

  it('does not subscribe when symbol is empty', () => {
    renderHook(() => usePerpsTopOfBook({ symbol: '' }));

    expect(mockSubscribeToSymbol).not.toHaveBeenCalled();
  });

  it('calls unsubscribe on unmount', () => {
    const { unmount } = renderHook(() => usePerpsTopOfBook({ symbol: 'BTC' }));

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalled();
  });

  it('resubscribes when symbol changes', () => {
    const { rerender } = renderHook(
      ({ symbol }) => usePerpsTopOfBook({ symbol }),
      { initialProps: { symbol: 'BTC' } },
    );

    rerender({ symbol: 'ETH' });

    expect(mockSubscribeToSymbol).toHaveBeenCalledTimes(2);
  });

  it('drops the previous venue quote until the new venue ticks', () => {
    const { result, rerender } = renderHook(
      ({ providerId }: { providerId: 'hyperliquid' | 'lighter' }) =>
        usePerpsTopOfBook({ symbol: 'BTC', providerId }),
      { initialProps: { providerId: 'hyperliquid' } },
    );
    const firstCallback = (
      mockSubscribeToSymbol.mock.calls[0] as unknown as [
        { callback: (data: { bestBid: string; bestAsk: string }) => void },
      ]
    )[0].callback;
    act(() => firstCallback({ bestBid: '100', bestAsk: '101' }));
    expect(result.current).toEqual({ bestBid: '100', bestAsk: '101' });

    rerender({ providerId: 'lighter' });

    expect(result.current).toBeUndefined();
  });

  it('forwards the throttle to the top of book subscription', () => {
    renderHook(() => usePerpsTopOfBook({ symbol: 'BTC', throttleMs: 1000 }));

    expect(mockSubscribeToSymbol).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'BTC', throttleMs: 1000 }),
    );
  });

  it('keeps the same quote object when a tick repeats bid, ask and spread', () => {
    let callback: TopOfBookCallback | undefined;
    mockSubscribeToSymbol.mockImplementation((params) => {
      callback = params.callback;
      return mockUnsubscribe;
    });
    const { result } = renderHook(() => usePerpsTopOfBook({ symbol: 'BTC' }));
    act(() => callback?.({ bestBid: '100', bestAsk: '101', spread: '1' }));
    const firstQuote = result.current;

    act(() => callback?.({ bestBid: '100', bestAsk: '101', spread: '1' }));

    expect(result.current).toBe(firstQuote);
  });

  it('updates the quote when the best bid moves', () => {
    let callback: TopOfBookCallback | undefined;
    mockSubscribeToSymbol.mockImplementation((params) => {
      callback = params.callback;
      return mockUnsubscribe;
    });
    const { result } = renderHook(() => usePerpsTopOfBook({ symbol: 'BTC' }));
    act(() => callback?.({ bestBid: '100', bestAsk: '101', spread: '1' }));

    act(() => callback?.({ bestBid: '100.5', bestAsk: '101', spread: '0.5' }));

    expect(result.current).toEqual({
      bestBid: '100.5',
      bestAsk: '101',
      spread: '0.5',
    });
  });
});
