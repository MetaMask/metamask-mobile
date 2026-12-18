import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import {
  resetSocialSession,
  createGifItem,
  createGifPageResponse,
} from '#app/core/Social/testUtils';
import { mapGifPage } from './gifPage';
import { fetchKlipyGifs } from './klipyClient';
import { useKlipyGifs } from './useKlipyGifs';

jest.mock('./klipyClient', () => ({
  ...jest.requireActual('./klipyClient'),
  fetchKlipyGifs: jest.fn(),
}));
jest.mock('../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en' },
}));

const mockPage = jest.mocked(fetchKlipyGifs);
const page = (ids: string[], hasNext = false) =>
  mapGifPage(
    createGifPageResponse({
      data: { data: ids.map((id) => createGifItem({ id })), has_next: hasNext },
    }),
  );

// Exact debounce boundaries require fake timers, which CV doesn't support.
describe('useGifPages with the direct provider', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);

  beforeEach(() => {
    jest.useFakeTimers();
    client = new QueryClient();
    mockPage.mockReset().mockResolvedValue(page(['trend']));
  });

  afterEach(() => {
    cleanup();
    client.clear();
    jest.useRealTimers();
  });

  it('waits 300ms for the latest search but dispatches trending immediately', async () => {
    const { rerender } = renderHook(
      (query: string) => useKlipyGifs(query, true),
      { wrapper, initialProps: '' },
    );
    expect(mockPage).toHaveBeenCalledWith(
      expect.objectContaining({ query: '', page: 1, locale: 'en' }),
    );

    rerender('fo');
    await act(async () => jest.advanceTimersByTimeAsync(299));
    rerender(' fold ');
    await act(async () => jest.advanceTimersByTimeAsync(299));
    expect(mockPage).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTimeAsync(1));

    expect(mockPage).toHaveBeenCalledTimes(2);
    expect(mockPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: 'fold', page: 1, locale: 'en' }),
    );
  });

  it('fetches fresh Klipy results after a viewer reset without Social sign-in', async () => {
    mockPage
      .mockResolvedValueOnce(page(['previous']))
      .mockResolvedValueOnce(page(['current']));
    const { result } = renderHook(() => useKlipyGifs('fold', true), {
      wrapper,
    });
    await act(async () => jest.advanceTimersByTimeAsync(300));
    await act(async () => jest.advanceTimersByTimeAsync(1));
    expect(result.current.gifs.map(({ id }) => id)).toEqual(['previous']);

    act(() => resetSocialSession());
    await act(async () => jest.advanceTimersByTimeAsync(1));

    expect(result.current.gifs.map(({ id }) => id)).toEqual(['current']);
  });

  it('skips both initial and manual requests while disabled', async () => {
    const { result } = renderHook(() => useKlipyGifs('fold', false), {
      wrapper,
    });

    result.current.retry();
    result.current.loadMore();
    await act(async () => jest.advanceTimersByTimeAsync(300));

    expect(mockPage).not.toHaveBeenCalled();
  });

  it('appends page two once and keeps the first occurrence of overlapping GIFs', async () => {
    mockPage
      .mockResolvedValueOnce(page(['a'], true))
      .mockResolvedValueOnce(page(['a', 'b']));
    const { result } = renderHook(() => useKlipyGifs('', true), { wrapper });
    await act(async () => jest.advanceTimersByTimeAsync(1));

    await act(async () => {
      result.current.loadMore();
      result.current.loadMore();
      await jest.advanceTimersByTimeAsync(1);
    });

    expect(mockPage).toHaveBeenCalledTimes(2);
    expect(mockPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
    );
    expect(result.current.gifs.map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('restarts at page one without replaying the retained pages on retry', async () => {
    mockPage
      .mockResolvedValueOnce(page(['a'], true))
      .mockResolvedValueOnce(page(['b'], true))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page(['fresh'], true));
    const { result } = renderHook(() => useKlipyGifs('', true), { wrapper });
    await act(async () => jest.advanceTimersByTimeAsync(1));
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        result.current.loadMore();
        await jest.advanceTimersByTimeAsync(1);
      });
    }
    expect(result.current.error).toBe('request_failed');

    await act(async () => {
      result.current.retry();
      await jest.advanceTimersByTimeAsync(1);
    });

    expect(mockPage.mock.calls.map(([params]) => params.page)).toEqual([
      1, 2, 3, 1,
    ]);
    expect(result.current.gifs.map(({ id }) => id)).toEqual(['fresh']);
    expect(result.current.error).toBeNull();
  });
});
