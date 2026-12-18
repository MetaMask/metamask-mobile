import { createElement, type ReactNode } from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
  type RenderHookResult,
} from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import ReactQueryService from '#app/core/ReactQueryService';
import {
  acquireSocialRealtime,
  positionByIdOptions,
  type Position,
} from '#app/core/Social';
import {
  resetSocialSession,
  clearSocialTestSession,
  createPosition,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import {
  useLivePosition,
  type UseLivePositionParams,
  type UseLivePositionResult,
} from './useLivePosition';

// The sheet's rendered fields cannot expose an HTTP freshness timestamp or
// control the order in which socket and HTTP callbacks finish.
const { queryClient: mockClient } = ReactQueryService;
const mockUnsubscribe = jest.fn();
const mockSubscribe = jest.fn();
let mockFocused = true;
let mockTier: string | null = 'WIFI';
let mockConnection: (event: { state: string }) => void;

jest.mock('#app/core/AppConstants', () => ({
  SOCIAL_API_URL: 'https://social.example.invalid',
}));
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: (): boolean => mockFocused,
}));
jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: (): string | null => mockTier,
}));
jest.mock('#app/core/Engine/Engine', () =>
  jest.requireMock('#app/core/Engine'),
);
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      BackendWebSocketService: { connect: jest.fn(), subscribe: mockSubscribe },
    },
    controllerMessenger: {
      subscribe: (name: string, listener: typeof mockConnection): void => {
        if (name === 'BackendWebSocketService:connectionStateChanged') {
          mockConnection = listener;
        }
      },
    },
  },
}));

const snapshot = createPosition({ tokenSymbol: 'SNAP' });
const { positionId, lastTradeAt } = snapshot;
const renderLive = (
  params: Partial<UseLivePositionParams> = {},
): RenderHookResult<UseLivePositionResult, unknown> =>
  renderHook(
    () =>
      useLivePosition({
        positionId,
        snapshot,
        isSnapshotLive: true,
        ...params,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: mockClient }, children),
    },
  );

const emit = (
  revision: number,
  patch: Partial<Position>,
  feedItemId = 'trade-card',
): void => {
  act(() => {
    const [{ callback }] =
      mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1];
    callback({
      channel: 'social.v1.feed.all',
      data: {
        version: 1,
        kind: 'feed-item',
        eventId: `event-${revision}`,
        feedItemId,
        revision,
        occurredAt: '2026-01-01T00:00:01.000Z',
        data: { positionId, lastTradeAt, ...patch },
      },
    });
  });
};

const reconnect = (): void => {
  act(() => {
    mockConnection({ state: 'disconnected' });
    mockConnection({ state: 'connected' });
  });
};

const subscribed = async (): Promise<void> => {
  await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
};

describe('useLivePosition', () => {
  let fetchMock: jest.SpiedFunction<typeof globalThis.fetch>;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockTier = 'WIFI';
    mockFocused = true;
    mockSubscribe.mockResolvedValue({
      channels: ['social.v1.feed.all'],
      subscriptionId: 'all',
      unsubscribe: mockUnsubscribe,
    });
    await setupSocialTestSession();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse(createPosition({ tokenSymbol: 'HTTP' })),
      );
  });

  afterEach(() => {
    cleanup();
    fetchMock.mockRestore();
    act(() => {
      clearSocialTestSession();
      focusManager.setFocused(undefined);
    });
    mockClient.clear();
    jest.useRealTimers();
  });

  it('renders a live snapshot instead of the previous HTTP result without fetching', async () => {
    const key = positionByIdOptions(positionId).queryKey;
    mockClient.setQueryData(key, createPosition());
    mockTier = null;

    const { result } = renderLive();
    await subscribed();

    expect(result.current.position).toBe(snapshot);
    expect(result.current.isRefreshed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockSubscribe).toHaveBeenCalledWith(
      expect.objectContaining({ channels: ['social.v1.feed.all'] }),
    );
  });

  it.each([
    ['the snapshot is absent', { snapshot: undefined }],
    ['the snapshot is not streaming', { isSnapshotLive: false }],
  ] as const)('reads the canonical HTTP query when %s', async (_, params) => {
    const key = positionByIdOptions(positionId).queryKey;

    const { result } = renderLive(params);

    await waitFor(() =>
      expect(result.current.position?.tokenSymbol).toBe('HTTP'),
    );
    expect(mockClient.getQueryData(key)).toEqual(result.current.position);
    expect(result.current.isRefreshed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retains a usable snapshot offline and resumes streaming on return', async () => {
    mockTier = 'NONE';
    const { result, rerender } = renderLive();
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(result.current.position).toBe(snapshot);

    mockTier = 'WIFI';
    rerender({});

    await subscribed();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('falls back to HTTP when the socket cannot go live', async () => {
    mockSubscribe.mockRejectedValueOnce(new Error('unavailable'));

    const { result } = renderLive();

    await waitFor(() =>
      expect(result.current.position?.tokenSymbol).toBe('HTTP'),
    );
  });

  it.each([403, 404])(
    'hides the snapshot and streamed revision after HTTP %i',
    async (status) => {
      fetchMock.mockResolvedValueOnce(jsonResponse({}, status));
      const { result } = renderLive();
      await subscribed();
      emit(1, { copyCount: 6 });

      reconnect();

      await waitFor(() => expect(result.current.position).toBeUndefined());
    },
  );

  it('keeps a later fill when the catch-up response predates the disconnect', async () => {
    const { result } = renderLive();
    await subscribed();
    emit(1, { tokenSymbol: 'NEW', lastTradeAt: lastTradeAt + 1 });

    reconnect();
    await waitFor(() =>
      expect(
        mockClient.getQueryData(positionByIdOptions(positionId).queryKey)
          ?.tokenSymbol,
      ).toBe('HTTP'),
    );

    expect(result.current.position?.tokenSymbol).toBe('NEW');
  });

  it('orders revisions per card, retains omitted fields and leaves HTTP freshness unchanged', async () => {
    const key = positionByIdOptions(positionId).queryKey;
    mockClient.setQueryData(key, snapshot, { updatedAt: 1000 });
    const { result } = renderLive();
    await subscribed();

    emit(3, { tokenSymbol: 'LIVE' });
    emit(3, { tokenSymbol: 'DUPLICATE' });
    emit(2, { tokenSymbol: 'LATE' });
    emit(4, { tokenSymbol: 'OTHER', positionId: 'other' });
    emit(1, { copyCount: 6 }, 'comment-card');

    await waitFor(() => expect(result.current.position?.copyCount).toBe(6));
    expect(result.current.position?.tokenSymbol).toBe('LIVE');
    expect(result.current.position?.trades).toBe(snapshot.trades);
    expect(mockClient.getQueryState(key)?.dataUpdatedAt).toBe(1000);
  });

  it('supersedes earlier edits on reconnect and ignores a late event with an older fill', async () => {
    const { result } = renderLive();
    await subscribed();
    emit(1, { tokenSymbol: 'BEFORE' });

    reconnect();
    await waitFor(() =>
      expect(result.current.position?.tokenSymbol).toBe('HTTP'),
    );
    emit(2, { tokenSymbol: 'LATE', lastTradeAt: lastTradeAt - 1 });
    emit(3, { copyCount: 9 });

    await waitFor(() => expect(result.current.position?.copyCount).toBe(9));
    expect(result.current.position?.tokenSymbol).toBe('HTTP');
  });

  it('reconciles on reconnect even when the service has a fresh position', async () => {
    const { result } = renderLive({ snapshot: undefined });
    await subscribed();
    await waitFor(() =>
      expect(result.current.position?.tokenSymbol).toBe('HTTP'),
    );
    fetchMock.mockResolvedValueOnce(
      jsonResponse(createPosition({ tokenSymbol: 'NEW' })),
    );

    reconnect();

    await waitFor(() =>
      expect(result.current.position?.tokenSymbol).toBe('NEW'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps a newer revision received during the reconnect read', async () => {
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const { result } = renderLive();
    await subscribed();
    emit(1, { tokenSymbol: 'BEFORE' });

    reconnect();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    emit(2, { tokenSymbol: 'DURING' });
    await act(async () =>
      response.resolve(jsonResponse(createPosition({ copyCount: 7 }))),
    );

    await waitFor(() => expect(result.current.position?.copyCount).toBe(7));
    expect(result.current.position?.tokenSymbol).toBe('DURING');
  });

  it('releases only the sheet on blur, catches up once, and releases the last reader on unmount', async () => {
    const releaseFeed = acquireSocialRealtime('all', {});
    const { rerender, unmount } = renderLive();
    await subscribed();

    mockFocused = false;
    rerender({});
    reconnect();
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(2));
    expect(fetchMock).not.toHaveBeenCalled();
    mockFocused = true;
    rerender({});
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    releaseFeed();
    expect(mockUnsubscribe).not.toHaveBeenCalled();
    unmount();

    await waitFor(() => expect(mockUnsubscribe).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops the lease in the background and reconciles on foreground', async () => {
    renderLive();
    await subscribed();

    act(() => focusManager.setFocused(false));
    await waitFor(() => expect(mockUnsubscribe).toHaveBeenCalledTimes(1));
    act(() => focusManager.setFocused(true));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it('drops snapshots and late socket callbacks when the viewer retires', async () => {
    // Detached query observers schedule GC even after session removal.
    jest.useFakeTimers();
    const { result } = renderLive();
    await subscribed();

    act(resetSocialSession);
    emit(1, { tokenSymbol: 'RETIRED' });

    expect(result.current.position).toBeUndefined();
    expect(
      mockClient
        .getQueryCache()
        .findAll({ queryKey: ['social'] })
        .every((query) => query.state.data === undefined),
    ).toBe(true);
  });
});
