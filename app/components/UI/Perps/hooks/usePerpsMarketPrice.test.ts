import { renderHook } from '@testing-library/react-native';
import { usePerpsMarketPrice } from './usePerpsMarketPrice';
import { usePerpsLivePrices, usePerpsLiveFocusedPrice } from './stream';

jest.mock('./stream', () => ({
  usePerpsLivePrices: jest.fn(),
  usePerpsLiveFocusedPrice: jest.fn(),
}));

const mockLivePrices = usePerpsLivePrices as jest.Mock;
const mockFocusedPrice = usePerpsLiveFocusedPrice as jest.Mock;

describe('usePerpsMarketPrice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLivePrices.mockReturnValue({});
    mockFocusedPrice.mockReturnValue(undefined);
  });

  it('returns 0 without a symbol', () => {
    const { result } = renderHook(() => usePerpsMarketPrice({}));

    expect(result.current).toBe(0);
    expect(mockLivePrices).toHaveBeenCalledWith(
      expect.objectContaining({ symbols: [] }),
    );
    expect(mockFocusedPrice).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('returns 0 while no price has arrived', () => {
    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(0);
  });

  it('prefers the focused mark price over the allMids price', () => {
    mockFocusedPrice.mockReturnValue({ markPrice: '101', price: '100' });
    mockLivePrices.mockReturnValue({ BTC: { markPrice: '90', price: '89' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(101);
  });

  it('falls back to the allMids mark price when there is no focused price', () => {
    mockLivePrices.mockReturnValue({ BTC: { markPrice: '90', price: '89' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(90);
  });

  it('falls back to the mid price when no mark price exists', () => {
    mockLivePrices.mockReturnValue({ BTC: { price: '89' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(89);
  });

  it('scopes both streams to the given exchange', () => {
    renderHook(() =>
      usePerpsMarketPrice({ symbol: 'BTC', providerId: 'lighter' }),
    );

    expect(mockLivePrices).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'lighter', symbols: ['BTC'] }),
    );
    expect(mockFocusedPrice).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'lighter', symbol: 'BTC' }),
    );
  });

  it.each([
    ['zero', '0'],
    ['NaN', 'NaN'],
  ])('ignores a %s mark price and uses the mid price', (_label, mark) => {
    mockLivePrices.mockReturnValue({ BTC: { markPrice: mark, price: '89' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(89);
  });

  it('returns 0 when neither price is usable', () => {
    mockLivePrices.mockReturnValue({ BTC: { markPrice: 'NaN', price: '0' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(0);
  });

  it('drops both subscriptions and returns 0 when disabled', () => {
    mockFocusedPrice.mockReturnValue({ markPrice: '101' });
    mockLivePrices.mockReturnValue({ BTC: { markPrice: '90' } });

    const { result } = renderHook(() =>
      usePerpsMarketPrice({ symbol: 'BTC', enabled: false }),
    );

    expect(result.current).toBe(0);
    expect(mockLivePrices).toHaveBeenCalledWith(
      expect.objectContaining({ symbols: [] }),
    );
    expect(mockFocusedPrice).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('falls through to allMids when the focused tick is unusable', () => {
    mockFocusedPrice.mockReturnValue({ markPrice: 'NaN', price: '0' });
    mockLivePrices.mockReturnValue({ BTC: { markPrice: '90', price: '89' } });

    const { result } = renderHook(() => usePerpsMarketPrice({ symbol: 'BTC' }));

    expect(result.current).toBe(90);
  });
});
