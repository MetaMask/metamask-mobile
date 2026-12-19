import URLParse from 'url-parse';
import { isSameOrigin } from '../url';
import {
  buildProviderMessage,
  getBridgeOriginForAllowedLoad,
  getProviderMessageOrigin,
  resolveCommittedDocumentUrl,
  shouldBindBridgeOnCommit,
  shouldCommitOnNavigationStateChange,
  shouldDisconnectBridgeOnLoadStart,
  shouldRebindBridgeOnBackForward,
} from '../../components/Views/BrowserTab/utils';

/**
 * A BackgroundBridge as the in-app browser sees it: the URL it was created
 * for, the origin it serves, and whether it was disconnected.
 */
export interface ModelBridge {
  url: string;
  origin: string;
  disconnected: boolean;
}

/** A phishing check started by `onLoadStart`, resolved later as allowed. */
export interface PendingPhishingCheck {
  loadStartId: number;
  url: string;
}

/** What happened to one provider message. */
export interface ProviderMessageOutcome {
  /** Origin passed to `BackgroundBridge.onMessage`, if the call was made. */
  passedOrigin?: string;
  /** Bridge the message was passed to. */
  bridge?: ModelBridge;
  /** Whether the bridge accepted the message and forwarded it to its port. */
  delivered: boolean;
}

/**
 * The `BrowserTab` WebView callbacks, reduced to the state behind the address
 * bar and the BackgroundBridge, running the same decisions in the same order.
 */
export interface BrowserNavigationModel {
  /** URL the address bar resolves to (`resolvedUrlRef`). */
  readonly resolvedUrl: string;
  /** Live bridge (`backgroundBridgeRef`). */
  readonly bridge: ModelBridge | undefined;
  onLoadStart(url: string): PendingPhishingCheck;
  onPhishingCheckAllowed(check: PendingPhishingCheck): void;
  onLoadEnd(url: string): void;
  /**
   * @returns The request id of the document-URL handshake a back/forward
   * navigation starts, if any
   */
  onNavigationStateChange(event: {
    navigationType: 'backforward' | 'other';
    loading: boolean;
    url: string;
  }): string | undefined;
  onDocumentUrlForUrlBar(requestId: string, url: string): void;
  onProviderMessage(
    frameUrl: string,
    pageReportedOrigin: string,
  ): ProviderMessageOutcome;
}

/**
 * Creates the navigation model of the in-app browser tab.
 *
 * @returns A model with no page loaded and no bridge
 */
export const createBrowserNavigationModel = (): BrowserNavigationModel => {
  let resolvedUrl = '';
  let loadingUrl = '';
  let loadStartId = 0;
  let bridge: ModelBridge | undefined;
  let requestCounter = 0;
  let pendingBackForward: { requestId: string; url: string } | null = null;

  const teardownBackgroundBridge = () => {
    if (bridge) {
      bridge.disconnected = true;
    }
    bridge = undefined;
  };

  const initializeBackgroundBridge = (urlBridge: string) => {
    let origin: string;
    try {
      origin = new URL(urlBridge).origin;
    } catch {
      return;
    }
    if (!origin || origin === 'null') {
      return;
    }
    teardownBackgroundBridge();
    bridge = { url: urlBridge, origin, disconnected: false };
  };

  const handleSuccessfulPageResolution = (url: string) => {
    const hostName = new URLParse(url).origin;
    if (resolvedUrl === url) {
      return;
    }
    resolvedUrl = url;
    if (shouldBindBridgeOnCommit(hostName, bridge?.url)) {
      initializeBackgroundBridge(hostName);
    }
  };

  return {
    get resolvedUrl() {
      return resolvedUrl;
    },
    get bridge() {
      return bridge;
    },
    onLoadStart(url) {
      loadStartId += 1;
      loadingUrl = url;
      if (shouldDisconnectBridgeOnLoadStart(url, bridge?.url)) {
        teardownBackgroundBridge();
      }
      return { loadStartId, url };
    },
    onPhishingCheckAllowed(check) {
      if (check.loadStartId !== loadStartId) {
        return;
      }
      const bridgeOrigin = getBridgeOriginForAllowedLoad({
        loadUrl: check.url,
        liveBridgeUrl: bridge?.url,
        webViewRemounted: false,
      });
      if (bridgeOrigin) {
        initializeBackgroundBridge(bridgeOrigin);
      }
    },
    onLoadEnd(url) {
      loadingUrl = '';
      handleSuccessfulPageResolution(url);
    },
    onNavigationStateChange({ navigationType, loading, url }) {
      if (navigationType === 'backforward') {
        if (loading || !url) {
          return undefined;
        }
        if (shouldRebindBridgeOnBackForward(url, bridge?.url)) {
          teardownBackgroundBridge();
          initializeBackgroundBridge(new URLParse(url).origin);
        }
        requestCounter += 1;
        const requestId = String(requestCounter);
        pendingBackForward = { requestId, url };
        return requestId;
      }
      if (shouldCommitOnNavigationStateChange({ loading, url, resolvedUrl })) {
        handleSuccessfulPageResolution(url);
      }
      return undefined;
    },
    onDocumentUrlForUrlBar(requestId, url) {
      if (!pendingBackForward || pendingBackForward.requestId !== requestId) {
        return;
      }
      const navigationUrl = pendingBackForward.url;
      pendingBackForward = null;
      const committedUrl = resolveCommittedDocumentUrl(navigationUrl, url);
      if (!committedUrl) {
        return;
      }
      handleSuccessfulPageResolution(committedUrl);
    },
    onProviderMessage(frameUrl, pageReportedOrigin) {
      const origin = getProviderMessageOrigin({
        frameUrl,
        loadingUrl,
        liveBridgeUrl: bridge?.url,
      });
      if (!origin || !bridge) {
        return { delivered: false };
      }
      const message = buildProviderMessage(
        { origin: pageReportedOrigin },
        origin,
      );
      // `BackgroundBridge.onMessage` forwards only a message whose origin is
      // the bridge's own.
      return {
        passedOrigin: message.origin,
        bridge,
        delivered: isSameOrigin(message.origin, bridge.origin),
      };
    },
  };
};
