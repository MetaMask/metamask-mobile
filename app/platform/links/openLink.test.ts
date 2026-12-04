import { Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import { URL as PolyfillURL } from 'react-native-url-polyfill';
import Routes from '../../constants/navigation/Routes';
import { METAMASK_DEEPLINK_HOSTS } from '../../core/DeeplinkManager/util/deeplinks';
import Logger from '../../util/Logger';
import { openLink } from '.';
import { createDeferred, flushPromises } from './testUtils';

const mockDispatch = jest.fn();
const mockNavigationGetter = jest.fn();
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
      mockNavigationGetter();
      return { dispatch: mockDispatch };
    },
  },
}));

const isAvailable = jest.mocked(InAppBrowser.isAvailable);
const openSheet = jest.mocked(InAppBrowser.open);
const logError = jest.mocked(Logger.error);
const logInfo = jest.mocked(Logger.log);

const SENTINEL = 'SENTINEL-secret';
const URL_WITH_SENTINELS = `https://Example.com./${SENTINEL}-path?token=${SENTINEL}-query#${SENTINEL}-fragment`;

const getLoggedText = (): string =>
  JSON.stringify([
    logError.mock.calls.map(([error, options]) => [
      error.message,
      error.stack,
      error.cause,
      options,
    ]),
    logInfo.mock.calls,
  ]);

describe('openLink', () => {
  let openURL: jest.SpyInstance;
  let afterEachRestore: (() => void) | undefined;

  beforeEach(() => {
    jest.resetAllMocks();
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    isAvailable.mockResolvedValue(true);
    openSheet.mockResolvedValue({ type: 'dismiss' });
    mockGetCurrentRoute.mockReturnValue({ name: 'Home', key: 'home' });
  });

  afterEach(() => {
    afterEachRestore?.();
    afterEachRestore = undefined;
    jest.restoreAllMocks();
  });

  describe('validation', () => {
    it.each([
      'https://transak.com',
      'https://example.com/path?x=1#frag',
      'HTTPS://Example.COM/Path',
      'https://example.com./',
      'https://example.com/a%20b',
      'https://example.com:8443/',
      'https://metamask.io/',
      'https://metamask.com/',
      'mailto:support@example.com',
      'tel:+15555550100',
      'itms-apps://apps.apple.com/app/id123',
      'market://details?id=io.metamask',
    ])('system dispatches the exact original string %s', async (url) => {
      const result = await openLink(url, { mode: 'system' });

      expect(result).toEqual({ status: 'opened', mode: 'system' });
      expect(openURL).toHaveBeenCalledTimes(1);
      expect(openURL).toHaveBeenCalledWith(url);
    });

    it('sheet dispatches the exact original string', async () => {
      const url = 'HTTPS://Example.COM/Path?q=1';

      await openLink(url, { mode: 'sheet' });

      expect(openSheet).toHaveBeenCalledWith(url);
    });

    it.each([
      'mailto:support@example.com',
      'tel:+15555550100',
      'itms-apps://apps.apple.com/app/id123',
      'market://details?id=io.metamask',
    ])('sheet rejects the non-https scheme %s', async (url) => {
      const result = await openLink(url, { mode: 'sheet' });

      expect(result).toEqual({ status: 'rejected', reason: 'blocked-scheme' });
      expect(isAvailable).not.toHaveBeenCalled();
      expect(openSheet).not.toHaveBeenCalled();
    });

    it.each([
      'http://example.com',
      'ftp://example.com/file',
      'file:///etc/passwd',
      `${'java'}script:alert(1)`,
      'data:text/html,hello',
      'intent://scan#Intent;end',
      'custom-app://open',
    ])('rejects the scheme outside both allowlists %s', async (url) => {
      const system = await openLink(url, { mode: 'system' });
      const sheet = await openLink(url, { mode: 'sheet' });

      expect(system).toEqual({ status: 'rejected', reason: 'blocked-scheme' });
      expect(sheet).toEqual({ status: 'rejected', reason: 'blocked-scheme' });
      expect(openURL).not.toHaveBeenCalled();
    });

    it.each([
      'metamask://wallet',
      'METAMASK://wallet',
      'ethereum:0xabc@1',
      'wc:topic@2?relay-protocol=irn',
      'dapp://example.com',
      'solana:abc',
      'expo-metamask://x',
    ])('rejects the MetaMask scheme %s', async (url) => {
      const system = await openLink(url, { mode: 'system' });
      const sheet = await openLink(url, { mode: 'sheet' });

      expect(system).toEqual({ status: 'rejected', reason: 'metamask-link' });
      expect(sheet).toEqual({ status: 'rejected', reason: 'metamask-link' });
      expect(openURL).not.toHaveBeenCalled();
    });

    it.each(METAMASK_DEEPLINK_HOSTS)(
      'rejects the MetaMask host %s in every spelling',
      async (host) => {
        const urls = [
          `https://${host}/buy`,
          `https://${host.toUpperCase()}/buy`,
          `https://${host}./buy`,
          `https://evil.example@${host}/buy`,
        ];

        for (const url of urls) {
          expect(await openLink(url, { mode: 'system' })).toEqual({
            status: 'rejected',
            reason: 'metamask-link',
          });
          expect(await openLink(url, { mode: 'sheet' })).toEqual({
            status: 'rejected',
            reason: 'metamask-link',
          });
        }
        expect(openURL).not.toHaveBeenCalled();
      },
    );

    it.each([
      '',
      ' https://example.com',
      'https://example.com ',
      'https://exam ple.com',
      'https://example.com/a b',
      '\thttps://example.com',
      'https://example.com/\n',
      'https://example.com/\u0000',
      'https://example.com/\u007f',
      '\u00a0https://example.com',
      '/relative/path',
      'example.com',
      'www.example.com/path',
      'https://',
      'https:///path',
      'https:example.com',
      'https:/example.com',
      'https:\\\\example.com',
      'https://example.com\\@evil.com',
      'https://user@example.com',
      'https://user:pass@example.com',
      'https://link.metamask.io@evil.com',
      'https://:443',
      'https://example.com:99999',
    ])('rejects the invalid or ambiguous input %j', async (url) => {
      const system = await openLink(url, { mode: 'system' });
      const sheet = await openLink(url, { mode: 'sheet' });

      expect(system.status).toBe('rejected');
      expect(sheet.status).toBe('rejected');
      expect(openURL).not.toHaveBeenCalled();
      expect(openSheet).not.toHaveBeenCalled();
    });

    it('reports invalid-url for a malformed https input', async () => {
      const result = await openLink('https://user@example.com', {
        mode: 'system',
      });

      expect(result).toEqual({ status: 'rejected', reason: 'invalid-url' });
    });

    it('does not run callbacks, openers or error logging for a rejection', async () => {
      const onOpen = jest.fn();

      await openLink('http://example.com', { mode: 'system', onOpen });

      expect(onOpen).not.toHaveBeenCalled();
      expect(openURL).not.toHaveBeenCalled();
      expect(logInfo).toHaveBeenCalledTimes(1);
      expect(logError).not.toHaveBeenCalled();
    });

    it('classifies links the same under the app URL polyfill', async () => {
      const nativeUrl = global.URL;
      global.URL = PolyfillURL as typeof URL;
      afterEachRestore = () => {
        global.URL = nativeUrl;
      };

      const accepted = await openLink('https://Example.com./a%20b', {
        mode: 'system',
      });
      const mailto = await openLink('mailto:a@example.com', { mode: 'system' });
      const metamask = await openLink(
        `https://${METAMASK_DEEPLINK_HOSTS[0].toUpperCase()}./x`,
        { mode: 'system' },
      );
      const userinfo = await openLink('https://link.metamask.io@evil.com', {
        mode: 'system',
      });
      const blocked = await openLink(`${'java'}script:alert(1)`, {
        mode: 'system',
      });

      expect(accepted.status).toBe('opened');
      expect(mailto.status).toBe('opened');
      expect(metamask).toEqual({ status: 'rejected', reason: 'metamask-link' });
      expect(userinfo).toEqual({ status: 'rejected', reason: 'invalid-url' });
      expect(blocked).toEqual({ status: 'rejected', reason: 'blocked-scheme' });
    });
  });

  it('resolves failed with a sanitized error when logging a rejection throws', async () => {
    logInfo.mockImplementationOnce(() => {
      throw new Error(SENTINEL);
    });

    const result = await openLink('http://example.com', { mode: 'system' });

    expect(result.status).toBe('failed');
    expect(logError).toHaveBeenCalledTimes(1);
    expect(getLoggedText()).not.toContain(SENTINEL);
  });

  describe('system mode', () => {
    it('preserves the failed result without retrying when error logging throws', async () => {
      openURL.mockRejectedValue(new Error(SENTINEL));
      logError.mockImplementationOnce(() => {
        throw new Error(SENTINEL);
      });

      const result = await openLink(URL_WITH_SENTINELS, { mode: 'system' });

      expect(result).toEqual({
        status: 'failed',
        error: new Error('open-link: system open failed'),
      });
      expect(logError).toHaveBeenCalledTimes(1);
    });

    it('calls Linking.openURL synchronously, before the first await', async () => {
      const pending = createDeferred<boolean>();
      openURL.mockReturnValue(pending.promise);

      const result = openLink('https://example.com', { mode: 'system' });

      expect(openURL).toHaveBeenCalledTimes(1);
      pending.resolve(true);
      await expect(result).resolves.toEqual({
        status: 'opened',
        mode: 'system',
      });
    });

    it('never probes canOpenURL or the native sheet', async () => {
      const canOpenURL = jest.spyOn(Linking, 'canOpenURL');

      await openLink('https://example.com', { mode: 'system' });

      expect(canOpenURL).not.toHaveBeenCalled();
      expect(isAvailable).not.toHaveBeenCalled();
    });

    it('reports onOpen once with the surface and normalized hostname', async () => {
      const onOpen = jest.fn();

      await openLink('HTTPS://Help.Example.COM./x', { mode: 'system', onOpen });

      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenCalledWith({
        mode: 'system',
        urlDomain: 'help.example.com',
      });
    });

    it.each(['mailto:a@example.com', 'tel:+15555550100'])(
      'reports an empty hostname for the hostless %s',
      async (url) => {
        const onOpen = jest.fn();

        await openLink(url, { mode: 'system', onOpen });

        expect(onOpen).toHaveBeenCalledWith({ mode: 'system', urlDomain: '' });
      },
    );

    it('calls onOpen before the opener is dispatched', async () => {
      const order: string[] = [];
      openURL.mockImplementation(async () => {
        order.push('open');
        return true;
      });

      await openLink('https://example.com', {
        mode: 'system',
        onOpen: () => order.push('onOpen'),
      });

      expect(order).toEqual(['onOpen', 'open']);
    });

    it.each([
      {
        failure: 'rejects',
        arrange: () => openURL.mockRejectedValue(new Error(SENTINEL)),
      },
      {
        failure: 'throws synchronously',
        arrange: () =>
          openURL.mockImplementation(() => {
            throw new Error(SENTINEL);
          }),
      },
    ])(
      'resolves failed with a sanitized error when the opener $failure',
      async ({ arrange }) => {
        arrange();

        const result = await openLink(URL_WITH_SENTINELS, { mode: 'system' });

        expect(result.status).toBe('failed');
        const error = (result as { error: Error }).error;
        expect(error).toBeInstanceOf(Error);
        expect(error.cause).toBeUndefined();
        expect(error.message).not.toContain(SENTINEL);
        expect(openURL).toHaveBeenCalledTimes(1);
        expect(openSheet).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalledTimes(1);
        expect(getLoggedText()).not.toContain(SENTINEL);
      },
    );

    it('is not blocked by an in-flight sheet', async () => {
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      openSheet.mockReturnValue(dismissal.promise);
      const sheet = openLink('https://example.com', { mode: 'sheet' });

      const system = await openLink('mailto:a@example.com', { mode: 'system' });

      expect(system.status).toBe('opened');
      dismissal.resolve({ type: 'dismiss' });
      await sheet;
    });
  });

  describe('sheet mode', () => {
    it('awaits availability, then opens, and resolves only after dismissal', async () => {
      const availability = createDeferred<boolean>();
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      isAvailable.mockReturnValue(availability.promise);
      openSheet.mockReturnValue(dismissal.promise);
      const onSheetDismissed = jest.fn();
      let settled = false;

      const result = openLink(
        'https://example.com',
        { mode: 'sheet' },
        onSheetDismissed,
      ).then((value) => {
        settled = true;
        return value;
      });
      await flushPromises();
      expect(openSheet).not.toHaveBeenCalled();

      availability.resolve(true);
      await flushPromises();
      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(settled).toBe(false);
      expect(onSheetDismissed).not.toHaveBeenCalled();

      dismissal.resolve({ type: 'dismiss' });
      await expect(result).resolves.toEqual({
        status: 'opened',
        mode: 'sheet',
      });
      expect(onSheetDismissed).toHaveBeenCalledTimes(1);
    });

    it.each(['cancel', 'dismiss'] as const)(
      'treats a native %s as a normal close without fallback',
      async (type) => {
        openSheet.mockResolvedValue({ type });

        const result = await openLink('https://example.com', {
          mode: 'sheet',
          fallback: 'system',
        });

        expect(result).toEqual({ status: 'opened', mode: 'sheet' });
        expect(openURL).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
      },
    );

    it('calls onOpen once for the sheet before the native open', async () => {
      const order: string[] = [];
      openSheet.mockImplementation(async () => {
        order.push('open');
        return { type: 'dismiss' };
      });

      await openLink('https://Example.com/x', {
        mode: 'sheet',
        onOpen: (info) => order.push(`onOpen:${info.mode}:${info.urlDomain}`),
      });

      expect(order).toEqual(['onOpen:sheet:example.com', 'open']);
    });

    describe('when unavailable', () => {
      beforeEach(() => {
        isAvailable.mockResolvedValue(false);
      });

      it('defaults to SimpleWebview and reports it as the first attempt', async () => {
        const onOpen = jest.fn();

        const result = await openLink('https://example.com/help', {
          mode: 'sheet',
          onOpen,
        });

        expect(result).toEqual({ status: 'opened', mode: 'webview' });
        expect(onOpen).toHaveBeenCalledTimes(1);
        expect(onOpen).toHaveBeenCalledWith({
          mode: 'webview',
          urlDomain: 'example.com',
        });
        expect(openSheet).not.toHaveBeenCalled();
        expect(openURL).not.toHaveBeenCalled();
        expect(mockDispatch).toHaveBeenCalledTimes(1);
        expect(mockDispatch.mock.calls[0][0]).toMatchObject({
          type: 'NAVIGATE',
          payload: {
            name: Routes.WEBVIEW.MAIN,
            params: {
              screen: Routes.WEBVIEW.SIMPLE,
              params: { url: 'https://example.com/help', title: undefined },
            },
          },
        });
        expect(logError).not.toHaveBeenCalled();
      });

      it('passes the title to the SimpleWebview fallback', async () => {
        await openLink('https://example.com/help', {
          mode: 'sheet',
          fallback: 'webview',
          title: 'Help',
        });

        expect(mockDispatch.mock.calls[0][0].payload.params.params).toEqual({
          url: 'https://example.com/help',
          title: 'Help',
        });
      });

      it('uses the validated string for the system fallback', async () => {
        const onOpen = jest.fn();

        const result = await openLink('https://Example.com/a', {
          mode: 'sheet',
          fallback: 'system',
          onOpen,
        });

        expect(result).toEqual({ status: 'opened', mode: 'system' });
        expect(openURL).toHaveBeenCalledTimes(1);
        expect(openURL).toHaveBeenCalledWith('https://Example.com/a');
        expect(onOpen).toHaveBeenCalledTimes(1);
        expect(onOpen).toHaveBeenCalledWith({
          mode: 'system',
          urlDomain: 'example.com',
        });
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
      });

      it('fails with a sanitized error and makes no attempt for fallback none', async () => {
        const onOpen = jest.fn();

        const result = await openLink(URL_WITH_SENTINELS, {
          mode: 'sheet',
          fallback: 'none',
          logContext: 'help-center',
          onOpen,
        });

        expect(result.status).toBe('failed');
        expect(onOpen).not.toHaveBeenCalled();
        expect(openURL).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalledTimes(1);
        expect(logError.mock.calls[0][1]).toEqual({
          tags: { feature: 'open-link', mode: 'sheet' },
          context: {
            name: 'open_link',
            data: { logContext: 'help-center', urlDomain: 'example.com' },
          },
        });
        expect(getLoggedText()).not.toContain(SENTINEL);
      });

      it('fails without logging the navigation getter when navigation is not ready', async () => {
        mockGetCurrentRoute.mockReturnValue(undefined);
        const onOpen = jest.fn();

        const result = await openLink('https://example.com', {
          mode: 'sheet',
          onOpen,
        });

        expect(result.status).toBe('failed');
        expect(mockNavigationGetter).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(onOpen).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalledTimes(1);
      });

      it('does not report success when the navigation dispatch throws', async () => {
        mockDispatch.mockImplementation(() => {
          throw new Error(SENTINEL);
        });

        const result = await openLink(URL_WITH_SENTINELS, { mode: 'sheet' });

        expect(result.status).toBe('failed');
        expect(mockDispatch).toHaveBeenCalledTimes(1);
        expect(logError).toHaveBeenCalledTimes(1);
        expect(getLoggedText()).not.toContain(SENTINEL);
      });

      it('does not retry after a failed system fallback', async () => {
        openURL.mockRejectedValue(new Error(SENTINEL));

        const result = await openLink(URL_WITH_SENTINELS, {
          mode: 'sheet',
          fallback: 'system',
        });

        expect(result.status).toBe('failed');
        expect(openURL).toHaveBeenCalledTimes(1);
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalledTimes(1);
        expect(getLoggedText()).not.toContain(SENTINEL);
      });
    });

    it.each([
      {
        failure: 'the availability check rejects',
        arrange: () => isAvailable.mockRejectedValue(new Error(SENTINEL)),
        expectedSurface: 'system',
      },
      {
        failure: 'the availability check throws synchronously',
        arrange: () =>
          isAvailable.mockImplementation(() => {
            throw new Error(SENTINEL);
          }),
        expectedSurface: 'system',
      },
      {
        failure: 'the native open rejects',
        arrange: () => openSheet.mockRejectedValue(new Error(SENTINEL)),
        expectedSurface: 'sheet',
      },
      {
        failure: 'the native open throws synchronously',
        arrange: () =>
          openSheet.mockImplementation(() => {
            throw new Error(SENTINEL);
          }),
        expectedSurface: 'sheet',
      },
    ])(
      'recovers once through the fallback when $failure',
      async ({ arrange, expectedSurface }) => {
        arrange();
        const onOpen = jest.fn();

        const result = await openLink(URL_WITH_SENTINELS, {
          mode: 'sheet',
          fallback: 'system',
          onOpen,
        });

        expect(result).toEqual({ status: 'opened', mode: 'system' });
        expect(openURL).toHaveBeenCalledTimes(1);
        expect(openURL).toHaveBeenCalledWith(URL_WITH_SENTINELS);
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(onOpen).toHaveBeenCalledTimes(1);
        expect(onOpen.mock.calls[0][0].mode).toBe(expectedSurface);
        expect(logError).toHaveBeenCalledTimes(1);
        expect(logError.mock.calls[0][1].tags).toEqual({
          feature: 'open-link',
          mode: 'sheet',
        });
        expect(getLoggedText()).not.toContain(SENTINEL);
      },
    );

    it('uses the webview fallback exactly once after a native open failure', async () => {
      openSheet.mockRejectedValue(new Error('boom'));

      const result = await openLink('https://example.com', { mode: 'sheet' });

      expect(result).toEqual({ status: 'opened', mode: 'webview' });
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(openURL).not.toHaveBeenCalled();
    });

    it('keeps the launch result and logs once when onOpen throws', async () => {
      const result = await openLink(URL_WITH_SENTINELS, {
        mode: 'sheet',
        fallback: 'system',
        onOpen: () => {
          throw new Error(SENTINEL);
        },
      });

      expect(result).toEqual({ status: 'opened', mode: 'sheet' });
      expect(openURL).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledTimes(1);
      expect(getLoggedText()).not.toContain(SENTINEL);
    });

    it('keeps the system launch result when onOpen throws', async () => {
      const result = await openLink('https://example.com', {
        mode: 'system',
        onOpen: () => {
          throw new Error(SENTINEL);
        },
      });

      expect(result).toEqual({ status: 'opened', mode: 'system' });
      expect(openURL).toHaveBeenCalledTimes(1);
      expect(logError).toHaveBeenCalledTimes(1);
    });
  });

  describe('sheet guard', () => {
    it('rejects a concurrent sheet open without opening or tracking', async () => {
      const dismissal = createDeferred<{ type: 'dismiss' }>();
      openSheet.mockReturnValue(dismissal.promise);
      const onOpen = jest.fn();
      const first = openLink('https://example.com/1', { mode: 'sheet' });

      const second = await openLink('https://example.com/2', {
        mode: 'sheet',
        onOpen,
      });

      expect(second).toEqual({ status: 'rejected', reason: 'in-flight' });
      expect(onOpen).not.toHaveBeenCalled();
      expect(isAvailable).toHaveBeenCalledTimes(1);
      expect(logInfo).toHaveBeenCalledTimes(1);
      expect(logError).not.toHaveBeenCalled();
      dismissal.resolve({ type: 'dismiss' });
      await expect(first).resolves.toEqual({ status: 'opened', mode: 'sheet' });
    });

    it('holds the guard while the availability check is pending', async () => {
      const availability = createDeferred<boolean>();
      isAvailable.mockReturnValueOnce(availability.promise);
      const first = openLink('https://example.com/1', { mode: 'sheet' });

      const second = await openLink('https://example.com/2', { mode: 'sheet' });

      expect(second).toEqual({ status: 'rejected', reason: 'in-flight' });
      availability.resolve(true);
      await first;
    });

    it('holds the guard through a pending fallback dispatch', async () => {
      isAvailable.mockResolvedValueOnce(false);
      const pending = createDeferred<boolean>();
      openURL.mockReturnValueOnce(pending.promise);
      const first = openLink('https://example.com/1', {
        mode: 'sheet',
        fallback: 'system',
      });
      await flushPromises();

      const second = await openLink('https://example.com/2', { mode: 'sheet' });

      expect(second).toEqual({ status: 'rejected', reason: 'in-flight' });
      pending.resolve(true);
      await first;
    });

    it.each([
      {
        outcome: 'success',
        arrange: () => openSheet.mockResolvedValue({ type: 'dismiss' }),
        fallback: 'none' as const,
      },
      {
        outcome: 'native failure with failed fallback',
        arrange: () => {
          openSheet.mockRejectedValue(new Error('boom'));
          mockGetCurrentRoute.mockReturnValue(undefined);
        },
        fallback: 'webview' as const,
      },
      {
        outcome: 'fallback none',
        arrange: () => isAvailable.mockResolvedValue(false),
        fallback: 'none' as const,
      },
    ])('releases the guard after $outcome', async ({ arrange, fallback }) => {
      arrange();
      await openLink('https://example.com/1', { mode: 'sheet', fallback });
      isAvailable.mockResolvedValue(true);
      openSheet.mockResolvedValue({ type: 'dismiss' });

      const next = await openLink('https://example.com/2', { mode: 'sheet' });

      expect(next).toEqual({ status: 'opened', mode: 'sheet' });
    });

    it('releases the guard after a rejected validation', async () => {
      await openLink('http://example.com', { mode: 'sheet' });

      const next = await openLink('https://example.com', { mode: 'sheet' });

      expect(next.status).toBe('opened');
    });
  });
});
