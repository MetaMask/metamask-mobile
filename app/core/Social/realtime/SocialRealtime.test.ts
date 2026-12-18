import { createDeferredPromise } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import type { WebSocketSubscription } from '@metamask/core-backend';
import { resetSocialSession } from '../session/lifecycle';
import {
  clearSocialTestSession,
  createFeedItem,
  setupSocialTestSession,
} from '../testUtils';
import { acquireSocialRealtime } from './SocialRealtime';

// Subscription IDs, partial acknowledgements and obsolete callbacks cannot
// be observed through a screen. Only the shared transport is faked here.
interface Subscription {
  channels: string[];
  channelType: string;
  callback: (message: { channel: string; data: unknown }) => void;
}
const mockSubscribe = jest.fn<Promise<WebSocketSubscription>, [Subscription]>();
const mockConnect = jest.fn();
const mockDisconnect = jest.fn();
const mockListeners = new Set<(event: { state: string }) => void>();
const stateEvent = 'BackendWebSocketService:connectionStateChanged';

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      BackendWebSocketService: {
        connect: mockConnect,
        subscribe: mockSubscribe,
        disconnect: mockDisconnect,
      },
    },
    controllerMessenger: {
      subscribe: (
        event: string,
        listener: (event: { state: string }) => void,
      ): void => {
        if (event === stateEvent) {
          mockListeners.add(listener);
        }
      },
      unsubscribe: (
        event: string,
        listener: (event: { state: string }) => void,
      ): void => {
        if (event === stateEvent) {
          mockListeners.delete(listener);
        }
      },
    },
  },
}));
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {},
}));

const all = 'social.v1.feed.all';
const trending = 'social.v1.feed.trending';
const item = createFeedItem();
const event = {
  version: 1,
  kind: 'feed-item',
  feedItemId: item.feedItemId,
  eventId: item.eventId,
  revision: 1,
  occurredAt: item.occurredAt,
  data: item,
};
const subscription = (
  channels: string[],
  subscriptionId = 'id',
): WebSocketSubscription => ({
  channels,
  subscriptionId,
  channelType: 'social.v1',
  unsubscribe: jest.fn().mockResolvedValue({ failed: [] }),
});
const connection = (state: string): void =>
  mockListeners.forEach((notify) => notify({ state }));

describe('Social realtime leases', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockSubscribe
      .mockReset()
      .mockImplementation(async ({ channels }) =>
        subscription(channels, channels.join(',')),
      );
    await setupSocialTestSession();
  });

  afterEach(clearSocialTestSession);

  it('shares one union across a feed and sheet, releasing only the last reader', async () => {
    const shared = subscription([all, trending]);
    const last = subscription([all], 'last');
    mockSubscribe.mockResolvedValueOnce(shared).mockResolvedValueOnce(last);
    const onStatus = jest.fn();
    const releaseFeed = acquireSocialRealtime('all', {});
    const releaseSheet = acquireSocialRealtime('all', { onStatus });
    const releaseTrending = acquireSocialRealtime('trending', {});
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));

    releaseFeed();
    releaseFeed();
    releaseTrending();
    await waitFor(() => expect(shared.unsubscribe).toHaveBeenCalledTimes(1));
    releaseSheet();

    await waitFor(() => expect(last.unsubscribe).toHaveBeenCalledTimes(1));
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
    expect(mockSubscribe).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        channels: [all, trending],
        channelType: 'social.v1',
      }),
    );
    expect(mockSubscribe).toHaveBeenLastCalledWith(
      expect.objectContaining({ channels: [all] }),
    );
    expect(mockListeners.size).toBe(0);
    expect(mockDisconnect).not.toHaveBeenCalled();
  });

  it('routes single and batched notifications only to matching leases, skipping malformed siblings', async () => {
    const onEvent = jest.fn();
    const onPosition = jest.fn();
    const onStatus = jest.fn();
    acquireSocialRealtime('all', { onPosition, onStatus });
    acquireSocialRealtime('trending', { onEvent });
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));
    const [{ callback }] = mockSubscribe.mock.calls[0];

    callback({ channel: all, data: event });
    callback({
      channel: trending,
      data: [null, { ...event, data: { metadata: {} } }, event],
    });
    callback({ channel: 'other', data: event });

    expect(onPosition).toHaveBeenCalledTimes(1);
    expect(onPosition).toHaveBeenCalledWith(event);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(event, 'trending');
  });

  it('serializes scope changes and leaves a reused gateway ID open', async () => {
    const pending = createDeferredPromise<WebSocketSubscription>();
    const first = subscription([all]);
    mockSubscribe
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(subscription([all, trending]));
    const onEvent = jest.fn();
    acquireSocialRealtime('all', { onEvent });
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    const onStatus = jest.fn();

    acquireSocialRealtime('trending', { onStatus });
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    pending.resolve(first);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));
    mockSubscribe.mock.calls[0][0].callback({ channel: all, data: event });

    expect(first.unsubscribe).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it('reports only acknowledged channels as live', async () => {
    mockSubscribe.mockResolvedValue(subscription([all]));
    const onAll = jest.fn();
    const onTrending = jest.fn();

    acquireSocialRealtime('all', { onStatus: onAll });
    acquireSocialRealtime('trending', { onStatus: onTrending });

    await waitFor(() => expect(onTrending).toHaveBeenCalledWith('unavailable'));
    expect(onAll).toHaveBeenCalledWith('live');
  });

  it('retains a working sheet lease when a replacement drops its channel', async () => {
    const shared = subscription([all]);
    const incomplete = subscription([trending], 'incomplete');
    mockSubscribe
      .mockResolvedValueOnce(shared)
      .mockResolvedValueOnce(incomplete);
    const onPosition = jest.fn();
    const onStatus = jest.fn();
    acquireSocialRealtime('all', { onPosition, onStatus });
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));
    const onTrending = jest.fn();

    acquireSocialRealtime('trending', { onStatus: onTrending });
    await waitFor(() => expect(onTrending).toHaveBeenCalledWith('unavailable'));
    mockSubscribe.mock.calls[0][0].callback({ channel: all, data: event });

    expect(incomplete.unsubscribe).toHaveBeenCalledTimes(1);
    expect(shared.unsubscribe).not.toHaveBeenCalled();
    expect(onPosition).toHaveBeenCalledWith(event);
  });

  it('retries failed cleanup before subscribing again without disconnecting', async () => {
    const unsubscribe = jest
      .fn()
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue({ failed: [] });
    mockSubscribe.mockResolvedValueOnce({
      ...subscription([all]),
      unsubscribe,
    });
    const onStatus = jest.fn();
    const release = acquireSocialRealtime('all', { onStatus });
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));

    release();
    await waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
    acquireSocialRealtime('trending', { onStatus });

    await waitFor(() => expect(onStatus).toHaveBeenCalledTimes(2));
    expect(unsubscribe).toHaveBeenCalledTimes(2);
    expect(mockDisconnect).not.toHaveBeenCalled();
  });

  it('rejects old callbacks and notifies reconnect only after resubscription', async () => {
    const onReconnect = jest.fn();
    const onStatus = jest.fn();
    const onEvent = jest.fn();
    const pending = createDeferredPromise<WebSocketSubscription>();
    acquireSocialRealtime('all', { onReconnect, onStatus, onEvent });
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('live'));
    mockSubscribe.mockReturnValueOnce(pending.promise);

    connection('disconnected');
    connection('connected');
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(2));
    expect(onStatus).toHaveBeenLastCalledWith('unavailable');
    expect(onReconnect).not.toHaveBeenCalled();
    pending.resolve(subscription([all]));
    await waitFor(() => expect(onReconnect).toHaveBeenCalledTimes(1));
    mockSubscribe.mock.calls[0][0].callback({ channel: all, data: event });

    expect(onStatus).toHaveBeenLastCalledWith('live');
    expect(onEvent).not.toHaveBeenCalled();
  });

  it('recovers from a failed subscription on the next acquisition', async () => {
    mockSubscribe.mockRejectedValueOnce(new Error('unavailable'));
    const onStatus = jest.fn();
    const release = acquireSocialRealtime('all', { onStatus });
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('unavailable'));

    release();
    acquireSocialRealtime('all', { onStatus });

    await waitFor(() => expect(onStatus).toHaveBeenLastCalledWith('live'));
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it('closes a late handle after reset without publishing to a same-viewer replacement', async () => {
    const onStatus = jest.fn();
    const onEvent = jest.fn();
    const pending = createDeferredPromise<WebSocketSubscription>();
    const late = subscription([all]);
    mockSubscribe.mockReturnValueOnce(pending.promise);
    acquireSocialRealtime('all', { onStatus });
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));

    resetSocialSession();
    await setupSocialTestSession();
    const next = jest.fn();
    acquireSocialRealtime('all', { onEvent, onStatus: next });
    pending.resolve(late);
    await waitFor(() => expect(next).toHaveBeenCalledWith('live'));
    mockSubscribe.mock.calls[0][0].callback({ channel: all, data: event });

    expect(late.unsubscribe).toHaveBeenCalledTimes(1);
    expect(onStatus).not.toHaveBeenCalled();
    expect(onEvent).not.toHaveBeenCalled();
  });
});
