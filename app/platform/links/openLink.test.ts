import { act, renderHook } from '@testing-library/react-native';
import { CommonActions } from '@react-navigation/native';
import { Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import { URL as PolyfillURL } from 'react-native-url-polyfill';
import createWebviewNavDetails from '../../components/Views/SimpleWebview/SimpleWebview.types';
import { METAMASK_DEEPLINK_HOSTS } from '../../core/DeeplinkManager/util/deeplinks';
import Logger from '../../util/Logger';
import { openLink, useOpenLink, type OpenLinkResult } from '.';
import { createDeferred, flushPromises } from './testUtils';

const HELP_URL = 'https://Example.com./help';
const SECRET = 'sentinel-secret';
const PRIVATE_URL = `${HELP_URL}/${SECRET}?token=${SECRET}#${SECRET}`;
const SYSTEM = { mode: 'system' } as const;
const SHEET = { mode: 'sheet' } as const;
const SYSTEM_FALLBACK = { ...SHEET, fallback: 'system' } as const;
const NO_FALLBACK = { ...SHEET, fallback: 'none' } as const;
const IN_FLIGHT = { status: 'rejected', reason: 'in-flight' };
const mockDispatch = jest.fn();
const mockNavigation = jest.fn();
const mockCurrentRoute = jest.fn();

jest.mock('react-native-inappbrowser-reborn', () => ({
  isAvailable: jest.fn(),
  open: jest.fn(),
}));
jest.mock('../../util/Logger', () => ({ log: jest.fn(), error: jest.fn() }));
jest.mock('../../core/NavigationService', () => ({
  getCurrentRoute: () => mockCurrentRoute(),
  get navigation() {
    mockNavigation();
    return { dispatch: mockDispatch };
  },
}));

const isAvailable = jest.mocked(InAppBrowser.isAvailable);
const openSheet = jest.mocked(InAppBrowser.open);
const logError = jest.mocked(Logger.error);
const logInfo = jest.mocked(Logger.log);

function throwSecret(): never {
  throw new Error(SECRET);
}

function expectSanitizedLog(): void {
  expect(logError).toHaveBeenCalledTimes(1);
  const [error, context] = logError.mock.calls[0];
  expect(
    JSON.stringify([error.message, error.stack, error.cause, context]),
  ).not.toContain(SECRET);
  expect(error.cause).toBeUndefined();
}

let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(() => {
  jest.resetAllMocks();
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  isAvailable.mockResolvedValue(true);
  openSheet.mockResolvedValue({ type: 'dismiss' });
  mockCurrentRoute.mockReturnValue({ name: 'Home', key: 'home' });
});

afterEach(() => jest.restoreAllMocks());

describe('validation', () => {
  const systemOnly = [
    'mailto:support@example.com',
    'tel:+15555550100',
    'itms-apps://apps.apple.com/app/id123',
    'market://details?id=io.metamask',
  ];

  it.each([
    'https://transak.com',
    'HTTPS://Example.COM./a%20b?x=1#frag',
    'https://example.com:8443/',
    'https://metamask.io/',
    'https://metamask.com/',
    ...systemOnly,
  ])('hands the original string %s to the OS', async (url) => {
    const onOpen = jest.fn();
    const result = await openLink(url, { ...SYSTEM, onOpen });

    expect(result).toEqual({ status: 'opened', mode: 'system' });
    expect(openURL.mock.calls).toEqual([[url]]);
    if (/^(mailto|tel):/.test(url)) {
      expect(onOpen).toHaveBeenCalledWith({ mode: 'system', urlDomain: '' });
    }
  });

  it.each(systemOnly)('rejects %s in sheet mode', async (url) => {
    await expect(openLink(url, SHEET)).resolves.toEqual({
      status: 'rejected',
      reason: 'blocked-scheme',
    });
    expect(isAvailable).not.toHaveBeenCalled();
  });

  it.each([
    ['blocked-scheme', 'http://example.com'],
    ['blocked-scheme', 'ftp://example.com/a'],
    ['blocked-scheme', 'file:///etc/passwd'],
    ['blocked-scheme', `${'java'}script:alert(1)`],
    ['blocked-scheme', 'data:text/html,hello'],
    ['blocked-scheme', 'intent://scan#Intent;end'],
    ['blocked-scheme', 'custom-app://open'],
    ['metamask-link', 'METAMASK://wallet'],
    ['metamask-link', 'ethereum:0xabc@1'],
    ['metamask-link', 'wc:topic@2?relay-protocol=irn'],
    ['metamask-link', 'dapp://example.com'],
    ['metamask-link', 'solana:abc'],
    ['metamask-link', 'expo-metamask://x'],
    ...METAMASK_DEEPLINK_HOSTS.flatMap((host) => [
      ['metamask-link', `https://${host}/buy`],
      ['metamask-link', `https://${host.toUpperCase()}./buy`],
      ['metamask-link', `https://evil.example@${host}/buy`],
    ]),
    ['invalid-url', ''],
    ['invalid-url', ' https://example.com'],
    ['invalid-url', 'https://example.com '],
    ['invalid-url', 'https://exam ple.com/a b'],
    ['invalid-url', '\u00a0https://example.com'],
    ['invalid-url', 'https://example.com/\u0000'],
    ['invalid-url', 'https://example.com/\u007f'],
    ['invalid-url', '/relative/path'],
    ['invalid-url', 'example.com'],
    ['invalid-url', 'https://'],
    ['invalid-url', 'https:///path'],
    ['invalid-url', 'https:example.com'],
    ['invalid-url', 'https:/example.com'],
    ['invalid-url', 'https:\\\\example.com'],
    ['invalid-url', 'https://example.com\\@evil.com'],
    ['invalid-url', 'https://user:pass@example.com'],
    ['invalid-url', 'https://link.metamask.io@evil.com'],
    ['invalid-url', 'https://:443'],
    ['invalid-url', 'https://example.com:99999'],
  ])('rejects as %s: %j', async (reason, url) => {
    const onOpen = jest.fn();

    for (const options of [SYSTEM, SHEET]) {
      const result = await openLink(url, { ...options, onOpen });
      expect(result).toEqual({ status: 'rejected', reason });
    }
    expect(onOpen).not.toHaveBeenCalled();
    expect(openURL).not.toHaveBeenCalled();
    expect(isAvailable).not.toHaveBeenCalled();
    expect(logInfo).toHaveBeenCalledTimes(2);
    expect(logError).not.toHaveBeenCalled();
  });

  it('applies the same checks with the app URL polyfill', async () => {
    const original = global.URL;
    global.URL = PolyfillURL as typeof global.URL;
    try {
      const host = METAMASK_DEEPLINK_HOSTS[0].toUpperCase();
      await expect(openLink(HELP_URL, SYSTEM)).resolves.toMatchObject({
        status: 'opened',
      });
      await expect(
        openLink('mailto:a@example.com', SYSTEM),
      ).resolves.toMatchObject({ status: 'opened' });
      await expect(
        openLink(`https://${host}./x`, SYSTEM),
      ).resolves.toMatchObject({ reason: 'metamask-link' });
      await expect(
        openLink('https://link.metamask.io@evil.com', SYSTEM),
      ).resolves.toMatchObject({ reason: 'invalid-url' });
    } finally {
      global.URL = original;
    }
  });
});

describe('openLink', () => {
  it('dispatches system synchronously after reporting the attempt, even during sheet availability', async () => {
    const availability = createDeferred<boolean>();
    isAvailable.mockReturnValue(availability.promise);
    const sheet = openLink(HELP_URL, NO_FALLBACK);
    const canOpenURL = jest.spyOn(Linking, 'canOpenURL');
    const onOpen = jest.fn();

    const system = openLink(HELP_URL, { ...SYSTEM, onOpen });

    expect(onOpen).toHaveBeenCalledWith({
      ...SYSTEM,
      urlDomain: 'example.com',
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.invocationCallOrder[0]).toBeLessThan(
      openURL.mock.invocationCallOrder[0],
    );
    expect(canOpenURL).not.toHaveBeenCalled();
    expect(isAvailable).toHaveBeenCalledTimes(1);
    availability.resolve(false);
    await sheet;
    await expect(system).resolves.toEqual({ status: 'opened', mode: 'system' });
  });

  it.each(['rejects', 'throws'])(
    'sanitizes a system opener that %s',
    async (failure) => {
      if (failure === 'throws') {
        openURL.mockImplementation(throwSecret);
      } else {
        openURL.mockRejectedValue(new Error(SECRET));
      }

      const result = await openLink(PRIVATE_URL, SYSTEM);

      expect(result).toEqual({
        status: 'failed',
        error: new Error('open-link: system open failed'),
      });
      expect(openURL).toHaveBeenCalledTimes(1);
      expect(mockDispatch).not.toHaveBeenCalled();
      expectSanitizedLog();
    },
  );

  it('preserves results when logging throws', async () => {
    logInfo.mockImplementationOnce(throwSecret);
    logError.mockImplementationOnce(throwSecret);

    const result = await openLink('http://example.com', SYSTEM);

    expect(result).toEqual({
      status: 'failed',
      error: new Error('open-link: unexpected failure'),
    });
    expectSanitizedLog();
  });

  it('rejects concurrent sheet calls while availability check is pending', async () => {
    const availability = createDeferred<boolean>();
    isAvailable.mockReturnValueOnce(availability.promise);

    const first = openLink(HELP_URL, SHEET);
    const duplicate = await openLink(HELP_URL, SHEET);
    availability.resolve(true);
    await first;

    expect(duplicate).toEqual(IN_FLIGHT);
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('reports attempt before opening the native sheet', async () => {
    const onOpen = jest.fn();

    const result = await openLink(HELP_URL, { ...SHEET, onOpen });

    expect(result).toEqual({ status: 'opened', mode: 'sheet' });
    expect(openSheet).toHaveBeenCalledWith(HELP_URL);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({
      ...SHEET,
      urlDomain: 'example.com',
    });
    expect(onOpen.mock.invocationCallOrder[0]).toBeLessThan(
      openSheet.mock.invocationCallOrder[0],
    );
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it.each(['cancel', 'dismiss'] as const)(
    'holds the sheet guard until native %s and releases after dismissal',
    async (type) => {
      const dismissal = createDeferred<{ type: typeof type }>();
      openSheet.mockReturnValueOnce(dismissal.promise);
      const onDismissed = jest.fn();

      const first = openLink(HELP_URL, SHEET, onDismissed);
      await flushPromises();
      const duplicate = await openLink(HELP_URL, SHEET);
      expect(onDismissed).not.toHaveBeenCalled();
      dismissal.resolve({ type });
      const firstResult = await first;
      const nextResult = await openLink(HELP_URL, SHEET);

      expect(duplicate).toEqual(IN_FLIGHT);
      expect(firstResult).toEqual({ status: 'opened', mode: 'sheet' });
      expect(onDismissed).toHaveBeenCalledTimes(1);
      expect(nextResult).toMatchObject({ status: 'opened' });
    },
  );

  it.each([undefined, 'Help'])(
    'dispatches the WebView fallback with title %s',
    async (title) => {
      isAvailable.mockResolvedValue(false);
      const onOpen = jest.fn();
      const onDismissed = jest.fn();

      const result = await openLink(
        HELP_URL,
        { ...SHEET, title, onOpen },
        onDismissed,
      );

      expect(result).toEqual({ status: 'opened', mode: 'webview' });
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(
        CommonActions.navigate(
          ...createWebviewNavDetails({ url: HELP_URL, title }),
        ),
      );
      expect(onOpen).toHaveBeenCalledWith({
        mode: 'webview',
        urlDomain: 'example.com',
      });
      expect(onDismissed).not.toHaveBeenCalled();
      expect(logError).not.toHaveBeenCalled();
    },
  );

  it('holds the sheet guard while system fallback is pending', async () => {
    isAvailable.mockResolvedValue(false);
    const pending = createDeferred<boolean>();
    openURL.mockReturnValueOnce(pending.promise);

    const first = openLink(HELP_URL, SYSTEM_FALLBACK);
    await flushPromises();
    const duplicate = await openLink(HELP_URL, SHEET);
    pending.resolve(true);
    const result = await first;

    expect(openURL).toHaveBeenCalledWith(HELP_URL);
    expect(duplicate).toEqual(IN_FLIGHT);
    expect(result).toEqual({ status: 'opened', mode: 'system' });
    expect(logError).not.toHaveBeenCalled();
  });

  it('fails without retrying when system fallback rejects', async () => {
    isAvailable.mockResolvedValue(false);
    openURL.mockRejectedValueOnce(new Error(SECRET));

    const result = await openLink(PRIVATE_URL, SYSTEM_FALLBACK);

    expect(result.status).toBe('failed');
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalled();
    expectSanitizedLog();
  });

  it.each([
    ['availability', 'rejects'],
    ['availability', 'throws'],
    ['open', 'rejects'],
    ['open', 'throws'],
  ])(
    'recovers once through system fallback when %s %s',
    async (step, failure) => {
      const nativeStep = step === 'open' ? openSheet : isAvailable;
      const mode = step === 'open' ? 'sheet' : 'system';
      if (failure === 'throws') {
        nativeStep.mockImplementation(throwSecret);
      } else {
        nativeStep.mockRejectedValue(new Error(SECRET));
      }
      const onOpen = jest.fn();

      const result = await openLink(PRIVATE_URL, {
        ...SYSTEM_FALLBACK,
        onOpen,
      });

      expect(result).toEqual({ status: 'opened', mode: 'system' });
      expect(openURL).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenCalledWith({ mode, urlDomain: 'example.com' });
      expectSanitizedLog();
    },
  );

  it.each([
    ['fallback disabled', NO_FALLBACK, 'sheet unavailable'],
    ['navigation unready', SHEET, 'navigation not ready'],
    ['navigation throws', SHEET, 'webview dispatch failed'],
  ] as const)(
    'fails safely and releases the guard with %s',
    async (scenario, options, message) => {
      isAvailable.mockResolvedValueOnce(false);
      if (scenario === 'navigation unready') {
        mockCurrentRoute.mockReturnValueOnce(undefined);
      }
      if (scenario === 'navigation throws') {
        mockDispatch.mockImplementationOnce(throwSecret);
      }
      const onOpen = jest.fn();

      const result = await openLink(PRIVATE_URL, {
        ...options,
        onOpen,
        logContext: 'help',
      });

      expect(result).toEqual({
        status: 'failed',
        error: new Error(`open-link: ${message}`),
      });
      expect(openURL).not.toHaveBeenCalled();
      if (scenario !== 'navigation throws') {
        expect(mockNavigation).not.toHaveBeenCalled();
        expect(onOpen).not.toHaveBeenCalled();
      }
      expectSanitizedLog();
      expect(logError.mock.calls[0][1]).toEqual({
        tags: { feature: 'open-link', mode: 'sheet' },
        context: {
          name: 'open_link',
          data: { logContext: 'help', urlDomain: 'example.com' },
        },
      });
      await expect(openLink(HELP_URL, SHEET)).resolves.toMatchObject({
        status: 'opened',
      });
    },
  );

  it.each([
    ['availability', 'sheet availability check failed'],
    ['open', 'sheet open failed'],
  ] as const)(
    'preserves the native %s error when fallback is none',
    async (step, message) => {
      const nativeStep = step === 'open' ? openSheet : isAvailable;
      nativeStep.mockRejectedValueOnce(new Error(SECRET));

      const result = await openLink(PRIVATE_URL, NO_FALLBACK);

      expect(result).toEqual({
        status: 'failed',
        error: new Error(`open-link: ${message}`),
      });
      expectSanitizedLog();
      expect(logError.mock.calls[0][0].message).toBe(`open-link: ${message}`);
    },
  );

  it.each([SYSTEM, SYSTEM_FALLBACK])(
    'preserves a successful $mode launch when onOpen throws',
    async (options) => {
      const result = await openLink(PRIVATE_URL, {
        ...options,
        onOpen: throwSecret,
      });

      expect(result).toEqual({ status: 'opened', mode: options.mode });
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(openURL).toHaveBeenCalledTimes(options.mode === 'system' ? 1 : 0);
      expectSanitizedLog();
    },
  );
});

describe('useOpenLink', () => {
  it('opens system synchronously and keeps a stable callback across isOpening transitions', async () => {
    const pending = createDeferred<boolean>();
    openURL.mockReturnValueOnce(pending.promise);
    const { result } = renderHook(useOpenLink);
    const open = result.current.openLink;
    let first!: Promise<OpenLinkResult>;

    act(() => {
      first = open(HELP_URL, SYSTEM);
    });

    expect(openURL).toHaveBeenCalledWith(HELP_URL);
    expect(result.current.isOpening).toBe(true);
    expect(result.current.openLink).toBe(open);

    await act(async () => {
      pending.resolve(true);
      await first;
    });

    expect(result.current.isOpening).toBe(false);
    expect(result.current.openLink).toBe(open);
  });

  it('rejects duplicate calls while a hook open is in flight', async () => {
    const pending = createDeferred<boolean>();
    openURL.mockReturnValueOnce(pending.promise);
    const { result } = renderHook(useOpenLink);
    const onOpen = jest.fn();
    let first!: Promise<OpenLinkResult>;

    act(() => {
      first = result.current.openLink(HELP_URL, { ...SYSTEM, onOpen });
    });
    const duplicate = await result.current.openLink(HELP_URL, {
      ...SYSTEM,
      onOpen,
    });
    await act(async () => {
      pending.resolve(true);
      await first;
    });

    expect(duplicate).toEqual(IN_FLIGHT);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('recovers after a failed or rejected open', async () => {
    openURL.mockRejectedValueOnce(new Error(SECRET));
    const { result } = renderHook(useOpenLink);

    const failed = await act(async () =>
      result.current.openLink(HELP_URL, SYSTEM),
    );
    const rejected = await act(async () =>
      result.current.openLink('http://example.com', SYSTEM),
    );
    const opened = await act(async () =>
      result.current.openLink(HELP_URL, SYSTEM),
    );

    expect(failed.status).toBe('failed');
    expect(rejected.status).toBe('rejected');
    expect(opened.status).toBe('opened');
  });

  it.each([true, false])(
    'shares the sheet guard across callers and closes only if mounted (%s)',
    async (mounted) => {
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      openSheet.mockReturnValueOnce(dismissal.promise);
      const first = renderHook(useOpenLink);
      const second = renderHook(useOpenLink);
      const closeSheet = jest.fn();
      let pending!: Promise<OpenLinkResult>;
      act(() => {
        pending = first.result.current.openLink(HELP_URL, {
          ...SHEET,
          closeSheet,
        });
      });
      await act(flushPromises);

      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(
        await act(async () => second.result.current.openLink(HELP_URL, SHEET)),
      ).toEqual(IN_FLIGHT);
      await expect(openLink(HELP_URL, SHEET)).resolves.toEqual(IN_FLIGHT);
      expect(closeSheet).not.toHaveBeenCalled();
      if (!mounted) {
        first.unmount();
      }
      await act(async () => {
        dismissal.resolve({ type: 'dismiss' });
        await pending;
      });

      expect(closeSheet).toHaveBeenCalledTimes(Number(mounted));
      await expect(pending).resolves.toEqual({
        status: 'opened',
        mode: 'sheet',
      });
    },
  );

  it.each([SHEET, SYSTEM_FALLBACK, NO_FALLBACK])(
    'does not close the caller without native dismissal: %j',
    async (options) => {
      isAvailable.mockResolvedValue(false);
      const { result } = renderHook(useOpenLink);
      const closeSheet = jest.fn();

      await act(async () =>
        result.current.openLink(HELP_URL, { ...options, closeSheet }),
      );

      expect(closeSheet).not.toHaveBeenCalled();
    },
  );

  it('preserves the native result and sanitizes a throwing closeSheet', async () => {
    const { result } = renderHook(useOpenLink);
    openSheet.mockResolvedValue({ type: 'cancel' });

    const outcome = await act(async () =>
      result.current.openLink(HELP_URL, {
        ...SYSTEM_FALLBACK,
        closeSheet: throwSecret,
      }),
    );

    expect(outcome).toEqual({ status: 'opened', mode: 'sheet' });
    expect(openURL).not.toHaveBeenCalled();
    expectSanitizedLog();
  });
});
