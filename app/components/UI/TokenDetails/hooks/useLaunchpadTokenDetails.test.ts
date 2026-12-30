import { act, renderHook } from '@testing-library/react-native';
import type { LaunchpadTokenEvent } from '@metamask/core-backend';
import {
  applyLaunchpadEvents,
  useLaunchpadTokenDetails,
} from './useLaunchpadTokenDetails';

const mockCall = jest.fn().mockResolvedValue(undefined);
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: (...args: unknown[]) => mockCall(...args),
      subscribe: (...args: unknown[]) => mockSubscribe(...args),
      unsubscribe: (...args: unknown[]) => mockUnsubscribe(...args),
    },
  },
}));

const ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:CRiMEpumpAsset11111111111111111111111111';
const OTHER_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:WAGMIpumpAsset1111111111111111111111111';
const CHANNEL = `launchpad-tokens.v1.${ASSET_ID}`;

const statsEvent = (
  fields: Partial<Extract<LaunchpadTokenEvent, { eventType: 'stats' }>> = {},
): LaunchpadTokenEvent => ({
  eventType: 'stats',
  timestamp: 1,
  assetId: ASSET_ID,
  ...fields,
});

const migratedEvent = (): LaunchpadTokenEvent => ({
  eventType: 'migrated',
  timestamp: 2,
  assetId: ASSET_ID,
});

const createdEvent = (): LaunchpadTokenEvent => ({
  eventType: 'created',
  timestamp: 0,
  assetId: ASSET_ID,
  graduationPercent: '0',
});

/** The `tokenUpdated` listener the hook registered most recently. */
const getTokenUpdatedHandler = () => {
  const registration = [...mockSubscribe.mock.calls]
    .reverse()
    .find(([event]) => event === 'LaunchpadTokenDetailsService:tokenUpdated');
  return registration?.[1] as (payload: {
    channel: string;
    events: LaunchpadTokenEvent[];
  }) => void;
};

const emit = (events: LaunchpadTokenEvent[], channel = CHANNEL) =>
  act(() => {
    getTokenUpdatedHandler()({ channel, events });
  });

describe('applyLaunchpadEvents', () => {
  it('takes the last valid value of each field in the batch', () => {
    const result = applyLaunchpadEvents(null, [
      statsEvent({ liquidity: '3942', holderCount: 78 }),
      statsEvent({ liquidity: '3815', holderCount: 69 }),
    ]);

    expect(result).toEqual({ liquidityUsd: 3815, holderCount: 69 });
  });

  it('keeps earlier fields when an event is partial', () => {
    const result = applyLaunchpadEvents(
      { liquidityUsd: 3942, holderCount: 78 },
      [statsEvent({ holderCount: 69 })],
    );

    expect(result).toEqual({ liquidityUsd: 3942, holderCount: 69 });
  });

  it.each([
    ['an empty string', ''],
    ['a non-numeric string', 'abc'],
    ['a negative number', '-5'],
    ['infinity', 'Infinity'],
  ])('drops liquidity given as %s', (_label, liquidity) => {
    const result = applyLaunchpadEvents(
      { liquidityUsd: 3942, holderCount: 78 },
      [statsEvent({ liquidity })],
    );

    expect(result).toEqual({ liquidityUsd: 3942, holderCount: 78 });
  });

  it.each([
    ['a fraction', 1.5],
    ['a negative number', -1],
  ])('drops a holder count given as %s', (_label, holderCount) => {
    const result = applyLaunchpadEvents(null, [statsEvent({ holderCount })]);

    expect(result).toBeNull();
  });

  it('ignores created events', () => {
    expect(applyLaunchpadEvents(null, [createdEvent()])).toBeNull();
  });

  it('keeps the last reading on a migrated event', () => {
    const previous = { liquidityUsd: 3942, holderCount: 78 };

    const result = applyLaunchpadEvents(previous, [migratedEvent()]);

    expect(result).toBe(previous);
  });

  it('applies events before a migrated event in the same batch', () => {
    const result = applyLaunchpadEvents(null, [
      statsEvent({ liquidity: '3815', holderCount: 69 }),
      migratedEvent(),
    ]);

    expect(result).toEqual({ liquidityUsd: 3815, holderCount: 69 });
  });

  it('ignores events after a migrated event in the same batch', () => {
    const result = applyLaunchpadEvents(
      { liquidityUsd: 3942, holderCount: 78 },
      [migratedEvent(), statsEvent({ liquidity: '100', holderCount: 1 })],
    );

    expect(result).toEqual({ liquidityUsd: 3942, holderCount: 78 });
  });

  it('returns the same object when nothing changed', () => {
    const previous = { liquidityUsd: 3942, holderCount: 78 };

    const result = applyLaunchpadEvents(previous, [
      statsEvent({ liquidity: '3942', holderCount: 78 }),
    ]);

    expect(result).toBe(previous);
  });
});

describe('useLaunchpadTokenDetails', () => {
  beforeEach(() => {
    mockCall.mockReset().mockResolvedValue(undefined);
    mockSubscribe.mockReset();
    mockUnsubscribe.mockReset();
  });

  it('returns null and does not subscribe when disabled', () => {
    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: false }),
    );

    expect(result.current).toBeNull();
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('listens for updates before subscribing to the channel', () => {
    renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );

    expect(mockSubscribe).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:tokenUpdated',
      expect.any(Function),
    );
    expect(mockCall).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:subscribe',
      { assetId: ASSET_ID },
    );
    expect(mockSubscribe.mock.invocationCallOrder[0]).toBeLessThan(
      mockCall.mock.invocationCallOrder[0],
    );
  });

  it('subscribes and unsubscribes an EVM token with a lowercase address', () => {
    const checksummedAssetId =
      'eip155:8453/erc20:0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed';
    const lowercaseAssetId =
      'eip155:8453/erc20:0x4ed4e862860bed51a9570b96d89af5e1b0efefed';

    const { result, unmount } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: checksummedAssetId, enabled: true }),
    );
    act(() => {
      getTokenUpdatedHandler()({
        channel: `launchpad-tokens.v1.${lowercaseAssetId}`,
        events: [statsEvent({ liquidity: '10', holderCount: 2 })],
      });
    });
    unmount();

    expect(result.current).toEqual({ liquidityUsd: 10, holderCount: 2 });
    expect(mockCall).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:subscribe',
      { assetId: lowercaseAssetId },
    );
    expect(mockCall).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:unsubscribe',
      { assetId: lowercaseAssetId },
    );
  });

  it('returns the live stats from a batch on its channel', () => {
    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );

    emit([statsEvent({ liquidity: '3815', holderCount: 69 })]);

    expect(result.current).toEqual({ liquidityUsd: 3815, holderCount: 69 });
  });

  it('ignores batches for another channel', () => {
    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );

    emit(
      [statsEvent({ liquidity: '3815', holderCount: 69 })],
      `launchpad-tokens.v1.${OTHER_ASSET_ID}`,
    );

    expect(result.current).toBeNull();
  });

  it('keeps the last reading and ignores later batches once migrated', () => {
    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );
    emit([statsEvent({ liquidity: '3815', holderCount: 69 })]);

    emit([migratedEvent()]);
    emit([statsEvent({ liquidity: '100', holderCount: 1 })]);

    expect(result.current).toEqual({ liquidityUsd: 3815, holderCount: 69 });
  });

  it('applies batches again after resubscribing post-migration', () => {
    const { result, unmount } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );
    emit([migratedEvent()]);
    unmount();

    const { result: reopened } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );
    emit([statsEvent({ liquidity: '3815', holderCount: 69 })]);

    expect(result.current).toBeNull();
    expect(reopened.current).toEqual({ liquidityUsd: 3815, holderCount: 69 });
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );
    const handler = getTokenUpdatedHandler();

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:tokenUpdated',
      handler,
    );
    expect(mockCall).toHaveBeenCalledWith(
      'LaunchpadTokenDetailsService:unsubscribe',
      { assetId: ASSET_ID },
    );
  });

  it('resets to null when the asset changes', () => {
    const { result, rerender } = renderHook(
      ({ assetId }: { assetId: string }) =>
        useLaunchpadTokenDetails({ assetId, enabled: true }),
      { initialProps: { assetId: ASSET_ID } },
    );
    emit([statsEvent({ liquidity: '3815', holderCount: 69 })]);

    rerender({ assetId: OTHER_ASSET_ID });

    expect(result.current).toBeNull();
  });

  it('does not throw when the subscribe action is not registered', () => {
    mockCall.mockImplementationOnce(() => {
      throw new Error('A handler for this action has not been registered');
    });

    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );

    expect(result.current).toBeNull();
  });

  it('does not throw when the subscribe call returns no promise', () => {
    mockCall.mockReturnValueOnce(undefined);

    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );

    expect(result.current).toBeNull();
  });

  it('does not throw when the subscribe call rejects', async () => {
    mockCall.mockRejectedValueOnce(new Error('socket closed'));

    const { result } = renderHook(() =>
      useLaunchpadTokenDetails({ assetId: ASSET_ID, enabled: true }),
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toBeNull();
  });
});
