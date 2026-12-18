import { createElement, type ReactElement, type ReactNode } from 'react';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { addBreadcrumb } from '@sentry/react-native';
import { getSocialScope, positionByIdOptions } from '#app/core/Social';
import {
  resetSocialSession,
  clearSocialTestSession,
  createPosition,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { useTraderPosition } from './useTraderPosition';

const mockClient = createUIQueryClient([], {
  call: jest.fn(),
  subscribe: jest.fn(),
  unsubscribe: jest.fn(),
});

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));

jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: { queryClient: mockClient },
}));

jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));

const wrapper = ({ children }: { children: ReactNode }): ReactElement =>
  createElement(QueryClientProvider, { client: mockClient }, children);
const position = createPosition();
const { positionId } = position;
const originalFetch = globalThis.fetch;
const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();

describe('Social useTraderPosition', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    globalThis.fetch = request.mockReset();
    await setupSocialTestSession('viewer');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    cleanup();
    clearSocialTestSession();
    mockClient.clear();
    jest.useRealTimers();
  });

  it('shares a canonical scoped read with an imperative lookup', async () => {
    const pending = createDeferredPromise<Response>();
    request.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });
    expect(result.current.isLoading).toBe(true);
    const scope = getSocialScope();
    const otherReader = mockClient.fetchQuery(
      positionByIdOptions(positionId, scope),
    );
    pending.resolve(jsonResponse(position));

    await expect(otherReader).resolves.toEqual(position);
    await waitFor(() => expect(result.current.position).toEqual(position));
    expect(scope.profileId).toBe('viewer');
    expect(result.current.error).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not fetch without an id', async () => {
    mockClient.setQueryData(positionByIdOptions('').queryKey, null);

    const { result } = renderHook(() => useTraderPosition(undefined), {
      wrapper,
    });

    await expect(result.current.refetch()).rejects.toThrow('unavailable');

    expect(request).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('allows an explicit reconnect read when the live sheet disables automatic reads', async () => {
    request.mockResolvedValue(jsonResponse(position));
    const { result } = renderHook(
      () => useTraderPosition(positionId, { enabled: false }),
      { wrapper },
    );
    expect(request).not.toHaveBeenCalled();

    await act(async () => result.current.refetch());

    await waitFor(() => expect(result.current.position).toEqual(position));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('drops the previous position and refuses refresh after sign-out', async () => {
    request.mockResolvedValue(jsonResponse(position));
    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });
    await waitFor(() => expect(result.current.position).toEqual(position));

    act(() => resetSocialSession());

    expect(result.current.position).toBeUndefined();
    await expect(result.current.refetch()).rejects.toThrow('unavailable');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('exposes the missing-position fallback while retaining null in cache', async () => {
    request.mockResolvedValue(jsonResponse(null, 404));

    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current.error).toBe('Position not found'),
    );
    expect(result.current.position).toBeUndefined();
    expect(
      mockClient.getQueryData(positionByIdOptions(positionId).queryKey),
    ).toBeNull();
  });

  it('rejects a denied refresh and records the attempt only once', async () => {
    mockClient.setQueryData(positionByIdOptions(positionId).queryKey, position);
    request.mockResolvedValue(jsonResponse(null, 403));
    const { result } = renderHook(() => useTraderPosition(positionId), {
      wrapper,
    });

    await act(async () => {
      await expect(result.current.refetch()).rejects.toMatchObject({
        httpStatus: 403,
      });
    });

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.position).toBeUndefined();
    expect(
      jest
        .mocked(addBreadcrumb)
        .mock.calls.filter(([entry]) => entry.category === 'social_service'),
    ).toHaveLength(1);
    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'social_service',
      data: {
        operation: 'fetchPositionById',
        durationMs: expect.any(Number),
        outcome: 'http',
        httpStatus: 403,
      },
    });
  });
});
