import { act, renderHook } from '@testing-library/react-native';
import type {
  MarginAdjustmentLimits,
  SubscribeMarginAdjustmentLimitsParams,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { usePerpsMarginAdjustmentLimits } from './usePerpsMarginAdjustmentLimits';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: { context: { PerpsController: {} } },
}));
jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));

const mockUnsubscribe = jest.fn();
const mockSubscribe = jest.fn<
  () => void,
  [SubscribeMarginAdjustmentLimitsParams]
>();
const mockGetLimits = jest.fn();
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
const lastSubscription = (): SubscribeMarginAdjustmentLimitsParams => {
  const { calls } = mockSubscribe.mock;
  return calls[calls.length - 1][0];
};

describe('usePerpsMarginAdjustmentLimits', () => {
  beforeEach(() => {
    mockUnsubscribe.mockReset();
    mockGetLimits.mockReset();
    mockSubscribe.mockReset().mockReturnValue(mockUnsubscribe);
    Object.assign(Engine.context.PerpsController, {
      subscribeToMarginAdjustmentLimits: mockSubscribe,
      getMarginAdjustmentLimits: mockGetLimits,
    });
  });

  it('subscribes to the limits stream for the position and returns each delivery', () => {
    const { result } = render();
    expect(result.current).toBeUndefined();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(lastSubscription()).toMatchObject({
      symbol: 'BTC',
      providerId: 'hyperliquid',
    });

    act(() => lastSubscription().callback(limits));
    expect(result.current).toEqual(limits);

    const updated: MarginAdjustmentLimits = { ...limits, maxRemove: '20' };
    act(() => lastSubscription().callback(updated));
    expect(result.current).toEqual(updated);
    expect(mockGetLimits).not.toHaveBeenCalled();
  });

  it('keeps one stream across position updates while it is healthy', () => {
    const { rerender } = render();
    act(() => lastSubscription().callback(limits));

    rerender({ ...props, positionKey: '1|50000|10|550.00' });
    rerender({ ...props, positionKey: '2|50000|10|550.00' });

    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockUnsubscribe).not.toHaveBeenCalled();
  });

  it('reopens a stream that failed to open when the position changes', () => {
    const { result, rerender } = render();
    act(() => lastSubscription().onError?.(new Error('closed')));
    expect(result.current).toBeUndefined();

    rerender({ ...props, positionKey: '1|50000|10|550.00' });

    expect(mockSubscribe).toHaveBeenCalledTimes(2);
    act(() => lastSubscription().callback(limits));
    expect(result.current).toEqual(limits);
  });

  it('drops the last limits when the stream reports an error', () => {
    const { result } = render();
    act(() => lastSubscription().callback(limits));
    expect(result.current).toEqual(limits);

    act(() => lastSubscription().onError?.(new Error('closed')));

    expect(result.current).toBeUndefined();
  });

  it('drops the limits of another account and resubscribes', () => {
    const { result, rerender } = render();
    act(() => lastSubscription().callback(limits));

    rerender({ ...props, contextKey: '0xb|testnet' });

    expect(result.current).toBeUndefined();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it('ignores a delivery from a closed stream', () => {
    const { result, rerender } = render();
    const closed = lastSubscription();
    rerender({ ...props, contextKey: '0xb|testnet' });

    act(() => closed.callback(limits));

    expect(result.current).toBeUndefined();
  });

  it('returns a provider without the stream as unavailable', () => {
    const { result } = render();
    act(() =>
      lastSubscription().callback({
        status: 'unavailable',
        reason: 'provider',
      }),
    );

    expect(result.current).toEqual({
      status: 'unavailable',
      reason: 'provider',
    });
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
