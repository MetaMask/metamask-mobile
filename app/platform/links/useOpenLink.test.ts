import { act, renderHook } from '@testing-library/react-native';
import { Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Logger from '../../util/Logger';
import { openLink, useOpenLink } from '.';
import { createDeferred, flushPromises } from './testUtils';

const mockDispatch = jest.fn();
const mockGetCurrentRoute = jest.fn();

jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: { isAvailable: jest.fn(), open: jest.fn() },
}));

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    getCurrentRoute: () => mockGetCurrentRoute(),
    get navigation() {
      return { dispatch: mockDispatch };
    },
  },
}));

const isAvailable = jest.mocked(InAppBrowser.isAvailable);
const openSheet = jest.mocked(InAppBrowser.open);
const logError = jest.mocked(Logger.error);

type UseOpenLinkOptions = Parameters<
  ReturnType<typeof useOpenLink>['openLink']
>[1];

const SENTINEL = 'SENTINEL-secret';

describe('useOpenLink', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    isAvailable.mockResolvedValue(true);
    openSheet.mockResolvedValue({ type: 'dismiss' });
    mockGetCurrentRoute.mockReturnValue({ name: 'Home', key: 'home' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the callback identity stable and opens nothing on render', () => {
    const { result, rerender } = renderHook(() => useOpenLink());
    const initial = result.current.openLink;

    rerender({});

    expect(result.current.openLink).toBe(initial);
    expect(result.current.isOpening).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
    expect(openSheet).not.toHaveBeenCalled();
  });

  it('calls Linking.openURL synchronously for a system open', async () => {
    const pending = createDeferred<boolean>();
    openURL.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useOpenLink());
    let promise!: ReturnType<typeof result.current.openLink>;

    act(() => {
      promise = result.current.openLink('https://example.com', {
        mode: 'system',
      });
    });

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://example.com');
    expect(result.current.isOpening).toBe(true);
    await act(async () => {
      pending.resolve(true);
      await promise;
    });
    expect(result.current.isOpening).toBe(false);
    await expect(promise).resolves.toEqual({
      status: 'opened',
      mode: 'system',
    });
  });

  it('rejects a repeat call from the same instance with in-flight, system included', async () => {
    const pending = createDeferred<boolean>();
    openURL.mockReturnValue(pending.promise);
    const onOpen = jest.fn();
    const { result } = renderHook(() => useOpenLink());
    let first!: ReturnType<typeof result.current.openLink>;
    let second!: ReturnType<typeof result.current.openLink>;

    act(() => {
      first = result.current.openLink('https://example.com', {
        mode: 'system',
      });
      second = result.current.openLink('https://example.com/2', {
        mode: 'system',
        onOpen,
      });
    });

    await expect(second).resolves.toEqual({
      status: 'rejected',
      reason: 'in-flight',
    });
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve(true);
      await first;
    });
  });

  it('accepts a new call once the previous one settles, including after failure', async () => {
    openURL.mockRejectedValueOnce(new Error(SENTINEL));
    const { result } = renderHook(() => useOpenLink());

    const failed = await act(async () =>
      result.current.openLink('https://example.com', { mode: 'system' }),
    );
    const next = await act(async () =>
      result.current.openLink('https://example.com', { mode: 'system' }),
    );

    expect(failed.status).toBe('failed');
    expect(next.status).toBe('opened');
    expect(result.current.isOpening).toBe(false);
  });

  it('returns a validation rejection without holding the lock', async () => {
    const { result } = renderHook(() => useOpenLink());

    const rejected = await act(async () =>
      result.current.openLink('http://example.com', { mode: 'system' }),
    );
    const next = await act(async () =>
      result.current.openLink('https://example.com', { mode: 'system' }),
    );

    expect(rejected).toEqual({ status: 'rejected', reason: 'blocked-scheme' });
    expect(next.status).toBe('opened');
  });

  it('rejects overlapping sheet opens across hook instances and the imperative API', async () => {
    const dismissal = createDeferred<{ type: 'dismiss' }>();
    openSheet.mockReturnValue(dismissal.promise);
    const a = renderHook(() => useOpenLink());
    const b = renderHook(() => useOpenLink());
    let first!: ReturnType<typeof a.result.current.openLink>;

    act(() => {
      first = a.result.current.openLink('https://example.com/1', {
        mode: 'sheet',
      });
    });
    await act(flushPromises);
    const fromOtherHook = await act(async () =>
      b.result.current.openLink('https://example.com/2', { mode: 'sheet' }),
    );
    const fromImperative = await openLink('https://example.com/3', {
      mode: 'sheet',
    });

    expect(fromOtherHook).toEqual({ status: 'rejected', reason: 'in-flight' });
    expect(fromImperative).toEqual({ status: 'rejected', reason: 'in-flight' });
    expect(openSheet).toHaveBeenCalledTimes(1);
    await act(async () => {
      dismissal.resolve({ type: 'dismiss' });
      await first;
    });
    const after = await act(async () =>
      b.result.current.openLink('https://example.com/4', { mode: 'sheet' }),
    );
    expect(after.status).toBe('opened');
  });

  describe('closeSheet', () => {
    it('is not called until native dismissal, then once', async () => {
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      openSheet.mockReturnValue(dismissal.promise);
      const closeSheet = jest.fn();
      const { result } = renderHook(() => useOpenLink());
      let promise!: ReturnType<typeof result.current.openLink>;

      act(() => {
        promise = result.current.openLink('https://example.com', {
          mode: 'sheet',
          closeSheet,
        });
      });
      await act(flushPromises);
      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(closeSheet).not.toHaveBeenCalled();

      await act(async () => {
        dismissal.resolve({ type: 'dismiss' });
        await promise;
      });

      expect(closeSheet).toHaveBeenCalledTimes(1);
      await expect(promise).resolves.toEqual({
        status: 'opened',
        mode: 'sheet',
      });
    });

    it('is called once for a native cancel', async () => {
      openSheet.mockResolvedValue({ type: 'cancel' });
      const closeSheet = jest.fn();
      const { result } = renderHook(() => useOpenLink());

      await act(async () =>
        result.current.openLink('https://example.com', {
          mode: 'sheet',
          closeSheet,
        }),
      );

      expect(closeSheet).toHaveBeenCalledTimes(1);
    });

    const notClosingCases: {
      destination: string;
      options: UseOpenLinkOptions;
      arrange: () => void;
      url?: string;
    }[] = [
      {
        destination: 'webview fallback',
        options: { mode: 'sheet' },
        arrange: () => {
          isAvailable.mockResolvedValue(false);
        },
      },
      {
        destination: 'system fallback',
        options: { mode: 'sheet', fallback: 'system' },
        arrange: () => {
          isAvailable.mockResolvedValue(false);
        },
      },
      {
        destination: 'recovered native failure',
        options: { mode: 'sheet', fallback: 'system' },
        arrange: () => openSheet.mockRejectedValue(new Error('boom')),
      },
      {
        destination: 'failed request',
        options: { mode: 'sheet', fallback: 'none' },
        arrange: () => {
          isAvailable.mockResolvedValue(false);
        },
      },
      {
        destination: 'direct system open',
        options: { mode: 'system' },
        arrange: () => undefined,
      },
      {
        destination: 'rejected request',
        options: { mode: 'sheet' },
        arrange: () => undefined,
        url: 'http://example.com',
      },
    ];

    it.each(notClosingCases)(
      'is not called for a $destination',
      async ({ options, arrange, url = 'https://example.com' }) => {
        arrange();
        const closeSheet = jest.fn();
        const { result } = renderHook(() => useOpenLink());

        await act(async () =>
          result.current.openLink(url, { ...options, closeSheet }),
        );

        expect(closeSheet).not.toHaveBeenCalled();
      },
    );

    it('does not reject, reopen or log the raw error when closeSheet throws', async () => {
      const { result } = renderHook(() => useOpenLink());

      const outcome = await act(async () =>
        result.current.openLink('https://example.com', {
          mode: 'sheet',
          fallback: 'system',
          closeSheet: () => {
            throw new Error(SENTINEL);
          },
        }),
      );

      expect(outcome).toEqual({ status: 'opened', mode: 'sheet' });
      expect(openURL).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(logError.mock.calls)).not.toContain(SENTINEL);
    });

    it('is not called after the hook unmounts, and nothing else breaks', async () => {
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      openSheet.mockReturnValue(dismissal.promise);
      const closeSheet = jest.fn();
      const { result, unmount } = renderHook(() => useOpenLink());
      let promise!: ReturnType<typeof result.current.openLink>;
      act(() => {
        promise = result.current.openLink('https://example.com', {
          mode: 'sheet',
          closeSheet,
        });
      });
      await act(flushPromises);

      unmount();
      dismissal.resolve({ type: 'dismiss' });

      await expect(promise).resolves.toEqual({
        status: 'opened',
        mode: 'sheet',
      });
      expect(closeSheet).not.toHaveBeenCalled();
    });
  });

  it('forwards onOpen but never forwards closeSheet to the imperative layer', async () => {
    const onOpen = jest.fn();
    const { result } = renderHook(() => useOpenLink());

    await act(async () =>
      result.current.openLink('https://Example.com', {
        mode: 'system',
        onOpen,
        closeSheet: jest.fn(),
      }),
    );

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({
      mode: 'system',
      urlDomain: 'example.com',
    });
  });
});
