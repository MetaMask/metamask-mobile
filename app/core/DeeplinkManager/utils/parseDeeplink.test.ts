import { DeeplinkManager } from '../DeeplinkManager';
import extractURLParams from './extractURLParams';
import {
  handleDappUrl,
  createDappDeeplinkIntent,
  getDappUrl,
} from '../handlers/intent/handleDappUrl';
import handleUniversalLink from '../handlers/handleUniversalLink';
import connectWithWC from '../handlers/connectWithWC';
import parseDeeplink from './parseDeeplink';
import handleEthereumUrl from '../handlers/handleEthereumUrl';
import handleSolanaUrl from '../handlers/handleSolanaUrl';
import { handleWalletActivityPush } from '../handlers/intent/handleActivityDetailsUrl';
import AppConstants from '../../AppConstants';
import type { DeeplinkIntent } from '../types/DeeplinkIntent';
import {
  cancelDeeplinkProcessedTrace,
  endDeeplinkProcessedTrace,
} from '../../Performance/DeeplinkPerformance';

jest.mock('../../../constants/deeplinks');
jest.mock('../../../util/Logger');
jest.mock('../DeeplinkManager');
jest.mock('../../SDKConnect/utils/DevLogger');
jest.mock('../handlers/intent/handleDappUrl');
jest.mock('../handlers/handleUniversalLink');
jest.mock('../handlers/connectWithWC');
jest.mock('../handlers/handleEthereumUrl');
jest.mock('../handlers/handleSolanaUrl');
jest.mock('../handlers/intent/handleActivityDetailsUrl');
jest.mock('../../Performance/DeeplinkPerformance');
jest.mock('../../../../locales/i18n', () => ({
  strings: jest.fn((key) => key),
}));

const invalidUrls = [
  'htp://incorrect-format-urls',
  'http://',
  ':invalid-protocol://some-url',
  '',
  'https://?!&%5E#@()*]',
];

describe('parseDeeplink', () => {
  let instance: DeeplinkManager;
  const mockOnHandled = jest.fn();
  const mockBrowserCallBack = jest.fn();

  const mockHandleUniversalLinks = handleUniversalLink as jest.MockedFunction<
    typeof handleUniversalLink
  >;

  const mockHandleWCProtocol = connectWithWC as jest.MockedFunction<
    typeof connectWithWC
  >;

  const mockHandleDappProtocol = handleDappUrl as jest.MockedFunction<
    typeof handleDappUrl
  >;
  const mockCreateDappDeeplinkIntent =
    createDappDeeplinkIntent as jest.MockedFunction<
      typeof createDappDeeplinkIntent
    >;
  const mockGetDappUrl = getDappUrl as jest.MockedFunction<typeof getDappUrl>;

  const mockHandleEthereumUrl = handleEthereumUrl as jest.MockedFunction<
    typeof handleEthereumUrl
  >;
  const mockHandleSolanaUrl = handleSolanaUrl as jest.MockedFunction<
    typeof handleSolanaUrl
  >;

  beforeEach(() => {
    jest.clearAllMocks();
    instance = {} as unknown as DeeplinkManager;
    mockHandleEthereumUrl.mockResolvedValue(undefined);
    mockHandleSolanaUrl.mockResolvedValue(undefined);
    mockGetDappUrl.mockImplementation((urlObj) => {
      urlObj.set('protocol', 'https:');
      return urlObj.href;
    });
  });

  it('calls handleUniversalLinks for HTTP protocol', async () => {
    const url = 'http://example.com/';
    const browserCallBackMock = jest.fn();
    const onHandledMock = jest.fn();

    const { urlObj } = extractURLParams(url);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: browserCallBackMock,
      onHandled: onHandledMock,
    });

    expect(mockHandleUniversalLinks).toHaveBeenCalledWith({
      instance,
      handled: expect.any(Function),
      urlObj,
      browserCallBack: browserCallBackMock,
      url,
      source: 'testOrigin',
      mode: 'execute',
    });
  });

  it('calls handleUniversalLinks for HTTP and HTTPS protocols', async () => {
    const url = 'https://example.com/';
    const browserCallBackMock = jest.fn();
    const onHandledMock = jest.fn();

    const { urlObj } = extractURLParams(url);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: browserCallBackMock,
      onHandled: onHandledMock,
    });

    expect(mockHandleUniversalLinks).toHaveBeenCalledWith({
      instance,
      handled: expect.any(Function),
      urlObj,
      browserCallBack: browserCallBackMock,
      url,
      source: 'testOrigin',
      mode: 'execute',
    });
  });

  it('calls handleWCProtocol for WC protocol', async () => {
    const url = 'wc://example.com';
    const { params } = extractURLParams(url);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleWCProtocol).toHaveBeenCalledWith({
      handled: expect.any(Function),
      wcURL: url,
      origin: 'testOrigin',
      params,
    });
  });

  it('handles Ethereum URL', async () => {
    const url = 'ethereum://example.com';

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleEthereumUrl).toHaveBeenCalledWith({
      url,
      origin: 'testOrigin',
    });
  });

  it('handles Solana Pay URL', async () => {
    const url =
      'solana:7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV?amount=25.515000';

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleSolanaUrl).toHaveBeenCalledWith({
      url,
      origin: 'testOrigin',
    });
  });

  it('passes QR origin through to handleSolanaUrl', async () => {
    const url =
      'solana:7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV?amount=25.515000';

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'qr-code',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleSolanaUrl).toHaveBeenCalledWith({
      url,
      origin: 'qr-code',
    });
  });

  it('calls handleDappProtocol for DAPP protocol', async () => {
    const url = 'dapp://example.com';
    const { urlObj } = extractURLParams(url);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleDappProtocol).toHaveBeenCalledWith({
      handled: expect.any(Function),
      urlObj,
      browserCallBack: mockBrowserCallBack,
    });
  });

  it('calls handleUniversalLinks for METAMASK protocol', async () => {
    const url = 'metamask://example.com';
    const expectedMappedUrl = 'https://link.metamask.io/example.com';
    const { urlObj } = extractURLParams(expectedMappedUrl);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleUniversalLinks).toHaveBeenCalledWith({
      instance,
      handled: expect.any(Function),
      urlObj,
      browserCallBack: mockBrowserCallBack,
      url: expectedMappedUrl,
      source: 'testOrigin',
      mode: 'execute',
    });
  });

  it('passes a cold-start Social post URI and its author to the universal-link handler', async () => {
    const path =
      'social/post/c0dd845a-d225-4c72-80a3-453c7fce9cbe?traderId=trader-1';

    await parseDeeplink({
      deeplinkManager: instance,
      url: `metamask://${path}`,
      origin: 'testOrigin',
      isColdStart: true,
    });

    expect(mockHandleUniversalLinks).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `https://link.metamask.io/${path}`,
        isColdStart: true,
      }),
    );
  });

  it('maps the custom Money deposit scheme to the universal-link handler', async () => {
    const url = 'metamask://money-account-deposit';
    const expectedMappedUrl = 'https://link.metamask.io/money-account-deposit';
    const { urlObj } = extractURLParams(expectedMappedUrl);

    await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(mockHandleUniversalLinks).toHaveBeenCalledWith({
      instance,
      handled: expect.any(Function),
      urlObj,
      browserCallBack: mockBrowserCallBack,
      url: expectedMappedUrl,
      source: 'testOrigin',
      mode: 'execute',
    });
  });

  it('returns a dapp startup intent for DAPP protocol in resolve mode', async () => {
    const url = 'dapp://example.com';
    const intent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: 'BrowserTabHome',
      },
    };
    mockCreateDappDeeplinkIntent.mockReturnValueOnce(intent);

    const result = await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
      mode: 'resolve',
    });

    expect(result).toBe(intent);
    expect(mockOnHandled).toHaveBeenCalled();
    expect(mockHandleDappProtocol).not.toHaveBeenCalled();
    expect(mockCreateDappDeeplinkIntent).toHaveBeenCalledWith({
      url: 'https://example.com',
    });
  });

  it('returns false when protocol is not supported', async () => {
    const url = 'unsupported://example.com';

    const result = await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(result).toBe(false);
  });

  it('returns true when protocol is supported', async () => {
    const url = 'http://example.com';

    const result = await parseDeeplink({
      deeplinkManager: instance,
      url,
      origin: 'testOrigin',
      browserCallBack: mockBrowserCallBack,
      onHandled: mockOnHandled,
    });

    expect(result).toBe(true);
  });

  invalidUrls.forEach((url) => {
    it(`logs an error and alerts the user when an invalid URL is passed => url=${url}`, async () => {
      const result = await parseDeeplink({
        deeplinkManager: instance,
        url,
        origin: 'testOrigin',
        browserCallBack: mockBrowserCallBack,
        onHandled: mockOnHandled,
      });

      expect(result).toBe(false);
    });
  });

  describe('Processed trace settlement for non-HTTP protocols', () => {
    const mockEndProcessed = jest.mocked(endDeeplinkProcessedTrace);
    const mockCancelProcessed = jest.mocked(cancelDeeplinkProcessedTrace);

    it('ends the trace at handler_finished for WC protocol', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'wc://example.com',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: 7,
      });
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('ends the trace at handler_finished for ethereum protocol', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'ethereum://example.com',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: 7,
      });
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('ends the trace at handler_finished for solana protocol', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'solana:7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV?amount=1',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: 7,
      });
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('ends the trace at handler_finished for dapp protocol in execute mode', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'dapp://example.com',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: 7,
      });
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('cancels as rejected for unsupported protocol', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'unsupported://example.com',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'rejected',
        traceToken: 7,
      });
      expect(mockEndProcessed).not.toHaveBeenCalled();
    });

    it('cancels as error for invalid URL', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: 'not-a-url',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });

      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'error',
        traceToken: 7,
      });
      expect(mockEndProcessed).not.toHaveBeenCalled();
    });
  });

  describe('detached universal-link Processed trace settlement', () => {
    // The universal-link flow is not awaited in execute mode (it can block on
    // the interstitial), so the Processed trace is settled from a detached
    // continuation. Flush it before asserting.
    const flushDetachedFlow = () =>
      new Promise((resolve) => setImmediate(resolve));

    const mockEndProcessed = jest.mocked(endDeeplinkProcessedTrace);
    const mockCancelProcessed = jest.mocked(cancelDeeplinkProcessedTrace);

    const parseUniversalLink = async () => {
      const result = await parseDeeplink({
        deeplinkManager: instance,
        url: 'https://link.metamask.io/home',
        origin: 'testOrigin',
        processedTraceToken: 7,
      });
      await flushDetachedFlow();
      return result;
    };

    it('ends the trace at handler_finished with the owning token when the flow completes', async () => {
      mockHandleUniversalLinks.mockResolvedValueOnce(undefined);

      await parseUniversalLink();

      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: 7,
      });
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('cancels as rejected when the user declines the interstitial', async () => {
      mockHandleUniversalLinks.mockResolvedValueOnce(false);

      await parseUniversalLink();

      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'rejected',
        traceToken: 7,
      });
      expect(mockEndProcessed).not.toHaveBeenCalled();
    });

    it('cancels as error when the flow rejects', async () => {
      mockHandleUniversalLinks.mockRejectedValueOnce(new Error('boom'));

      await parseUniversalLink();

      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'error',
        traceToken: 7,
      });
      expect(mockEndProcessed).not.toHaveBeenCalled();
    });

    it('settles with a null token when this parse does not own the span', async () => {
      mockHandleUniversalLinks.mockResolvedValueOnce(undefined);

      await parseDeeplink({
        deeplinkManager: instance,
        url: 'https://link.metamask.io/home',
        origin: 'testOrigin',
      });
      await flushDetachedFlow();

      // A null token makes the end a no-op inside DeeplinkPerformance — the
      // recursive send/wc re-entry must not close the outer parse's span.
      expect(mockEndProcessed).toHaveBeenCalledWith({
        seam: 'handler_finished',
        traceToken: null,
      });
    });
  });

  describe('wallet_activity push-only activity-details route', () => {
    const activityDetailsQuery =
      '?chainId=eip155%3A137&txHash=0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&accountAddress=0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const pushUrl = `metamask://activity-details${activityDetailsQuery}`;
    const mockHandleWalletActivityPush = jest.mocked(handleWalletActivityPush);
    const sampleIntent: DeeplinkIntent = {
      target: {
        type: 'main-stack',
        routeName: 'ActivityDetails',
        params: {
          chainId: 'eip155:137',
          txIdentifier:
            '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
      },
    };

    it('delegates push-origin metamask://activity-details to handleWalletActivityPush in execute mode', async () => {
      mockHandleWalletActivityPush.mockReturnValueOnce(true);

      const result = await parseDeeplink({
        deeplinkManager: instance,
        url: pushUrl,
        origin: AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION,
        onHandled: mockOnHandled,
        processedTraceToken: 9,
      });

      expect(result).toBe(true);
      expect(mockHandleWalletActivityPush).toHaveBeenCalledWith({
        activityDetailsPath: activityDetailsQuery,
        mode: 'execute',
        handled: expect.any(Function),
        processedTraceToken: 9,
      });
      expect(mockHandleUniversalLinks).not.toHaveBeenCalled();
    });

    it('delegates push-origin metamask://activity-details to handleWalletActivityPush in resolve mode', async () => {
      mockHandleWalletActivityPush.mockReturnValueOnce(sampleIntent);

      const result = await parseDeeplink({
        deeplinkManager: instance,
        url: pushUrl,
        origin: AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION,
        onHandled: mockOnHandled,
        mode: 'resolve',
        processedTraceToken: 11,
      });

      expect(result).toBe(sampleIntent);
      expect(mockHandleWalletActivityPush).toHaveBeenCalledWith({
        activityDetailsPath: activityDetailsQuery,
        mode: 'resolve',
        handled: expect.any(Function),
        processedTraceToken: 11,
      });
      expect(mockHandleUniversalLinks).not.toHaveBeenCalled();
    });

    it('does not intercept metamask://activity-details from non-push origins', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: pushUrl,
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      expect(mockHandleWalletActivityPush).not.toHaveBeenCalled();
      expect(mockHandleUniversalLinks).toHaveBeenCalled();
    });

    it('does not intercept https activity-details universal links from push origin', async () => {
      await parseDeeplink({
        deeplinkManager: instance,
        url: `https://link.metamask.io/activity-details${activityDetailsQuery}`,
        origin: AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION,
      });

      expect(mockHandleWalletActivityPush).not.toHaveBeenCalled();
      expect(mockHandleUniversalLinks).toHaveBeenCalled();
    });
  });
});
