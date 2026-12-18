import { createElement, type ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import ReactQueryService from '#app/core/ReactQueryService';
import { paginatedTraderPositionsOptions } from '#app/core/Social';
import {
  clearSocialTestSession,
  createPosition,
  createPositionsResponse,
  jsonResponse,
  resetSocialSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { useTraderPositions } from './useTraderPositions';

const { queryClient: mockClient } = ReactQueryService;
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/Engine/Engine', () =>
  jest.requireMock('#app/core/Engine'),
);

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: mockClient }, children);
const address = 'paper-otter';
const interval = 30_000;
const fresh = createPositionsResponse({
  positions: [createPosition({ positionId: 'fresh' })],
});
const loaded = {
  pages: [
    createPositionsResponse({ positions: [] }),
    createPositionsResponse(),
  ],
  pageParams: [1, 2],
};

const tick = async () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(interval);
  });

// Timer boundaries and foreground/background changes need deterministic time.
describe('useTraderPositions foreground polling', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await setupSocialTestSession();
    focusManager.setFocused(true);
    for (const status of ['open', 'closed'] as const) {
      mockClient.setQueryData(
        paginatedTraderPositionsOptions(status, address).queryKey,
        loaded,
      );
    }
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(fresh));
  });

  afterEach(() => {
    cleanup();
    clearSocialTestSession();
    mockClient.clear();
    focusManager.setFocused(undefined);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('refreshes page one for both tabs without losing older pages', async () => {
    const { unmount } = renderHook(
      () =>
        useTraderPositions(address, {
          paginated: true,
          refetchInterval: interval,
        }),
      { wrapper },
    );

    await tick();
    unmount();
    await tick();

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    for (const status of ['open', 'closed'] as const) {
      const { queryKey } = paginatedTraderPositionsOptions(status, address);
      expect(mockClient.getQueryData(queryKey)).toEqual({
        pages: [fresh, loaded.pages[1]],
        pageParams: [1, 2],
      });
    }
  });

  it('skips the background and leaves a window missing page one untouched', async () => {
    const { queryKey } = paginatedTraderPositionsOptions('open', address);
    const retained = { ...loaded, pageParams: [8, 9] };
    mockClient.setQueryData(queryKey, retained);
    renderHook(
      () =>
        useTraderPositions(address, {
          paginated: true,
          refetchInterval: interval,
        }),
      { wrapper },
    );

    act(() => focusManager.setFocused(false));
    await tick();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    act(() => focusManager.setFocused(true));
    await tick();

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(mockClient.getQueryData(queryKey)).toEqual(retained);
  });

  it('revalidates stale page one immediately on foreground', async () => {
    renderHook(
      () =>
        useTraderPositions(address, {
          paginated: true,
          refetchInterval: interval,
        }),
      { wrapper },
    );
    act(() => focusManager.setFocused(false));
    await tick();

    await act(async () => {
      focusManager.setFocused(true);
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(jest.mocked(globalThis.fetch).mock.calls[0][0]).toContain(
      '/open?limit=100&page=1',
    );
  });

  it('keeps loaded pages when a poll fails', async () => {
    jest
      .mocked(globalThis.fetch)
      .mockImplementation(async () => jsonResponse({}, 429));
    const { queryKey } = paginatedTraderPositionsOptions('open', address);
    renderHook(
      () =>
        useTraderPositions(address, {
          paginated: true,
          refetchInterval: interval,
        }),
      { wrapper },
    );

    await tick();

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(mockClient.getQueryData(queryKey)).toEqual(loaded);
  });

  it('never starts a poll without an interval or after retirement', async () => {
    const { rerender } = renderHook(
      ({ refetchInterval }: { refetchInterval?: number }) =>
        useTraderPositions(address, { paginated: true, refetchInterval }),
      { wrapper, initialProps: {} },
    );

    await tick();
    rerender({ refetchInterval: interval });
    act(() => resetSocialSession());
    await tick();

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
