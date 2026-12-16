import { act, renderHook } from '@testing-library/react-native';
import type { MarginAdjustmentLimits } from '@metamask/perps-controller';
import { usePerpsMarginAdjustmentLimits } from './usePerpsMarginAdjustmentLimits';

const mockUnsubscribe = jest.fn();
const mockSubscribe = jest.fn<
  () => void,
  [{ callback: (limits?: MarginAdjustmentLimits) => void }]
>();
const mockReopenFailed = jest.fn();
const mockStream = {
  marginLimits: {
    subscribeToSymbol: mockSubscribe,
    reopenFailed: mockReopenFailed,
  },
};
jest.mock('../providers/PerpsStreamManager', () => ({
  usePerpsStream: () => mockStream,
}));

const limits: MarginAdjustmentLimits = {
  status: 'available',
  maxAdd: '315.35',
  maxRemove: '12.5',
};
const props = {
  symbol: 'BTC',
  providerId: 'hyperliquid' as const,
  contextKey: '0xa|testnet',
  positionKey: '1|50000|10|500.00',
  enabled: true,
};
const render = (overrides: Partial<typeof props> = {}) =>
  renderHook((hookProps) => usePerpsMarginAdjustmentLimits(hookProps), {
    initialProps: { ...props, ...overrides },
  });
const deliver = (next?: MarginAdjustmentLimits) =>
  act(() => mockSubscribe.mock.lastCall?.[0].callback(next));

describe('usePerpsMarginAdjustmentLimits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSubscribe.mockReturnValue(mockUnsubscribe);
  });

  it('returns the limits the channel delivers for the position', () => {
    const { result } = render();

    deliver(limits);

    expect(mockSubscribe).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'BTC', providerId: 'hyperliquid' }),
    );
    expect(result.current).toEqual(limits);
  });

  it('drops the last limits when the channel reports them unknown', () => {
    const { result } = render();
    deliver(limits);

    deliver(undefined);

    expect(result.current).toBeUndefined();
  });

  it('asks for failed streams again when the position changes, without resubscribing', () => {
    const { rerender } = render();
    mockReopenFailed.mockClear();

    rerender({ ...props, positionKey: '1|50000|10|550.00' });

    expect(mockReopenFailed).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  it('drops the limits of another account and resubscribes', () => {
    const { result, rerender } = render();
    deliver(limits);

    rerender({ ...props, contextKey: '0xb|testnet' });

    expect(result.current).toBeUndefined();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it('subscribes to nothing while disabled', () => {
    const { result } = render({ enabled: false });

    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(result.current).toBeUndefined();
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = render();

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });
});
