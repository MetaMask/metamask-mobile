import AppConstants from '../../../core/AppConstants';
import URLParse from 'url-parse';
import { isSameOrigin } from '../../../util/url';
import { DocumentUrlForUrlBarPayload, SessionENSNames } from './types';

const DEFAULT_HTTP_PORTS: Record<string, string> = {
  'http:': '80',
  'https:': '443',
};

/** Loopback hosts that are allowed to use non-default ports for local dev. */
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Returns true when a URL specifies an explicit HTTP/HTTPS port other than the
 * protocol default. Local development hosts are exempt.
 */
export const isDisallowedExplicitPort = (url: string): boolean => {
  try {
    const parsed = new URLParse(url);
    const defaultPort = DEFAULT_HTTP_PORTS[parsed.protocol];

    if (!defaultPort || !parsed.port) {
      return false;
    }

    if (LOCAL_HOSTNAMES.has(parsed.hostname)) {
      return false;
    }

    return parsed.port !== defaultPort;
  } catch {
    return false;
  }
};

/**
 * Generates a unique id used to correlate a document URL sync request with the
 * message the WebView posts back in response.
 */
export const createRequestId = (): string =>
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Type guard validating a message payload posted back from the WebView for a
 * document URL sync request. Requires a non-empty `requestId` and `url`, and an
 * optional `title` that, when present, must be a string.
 */
export const isDocumentUrlForUrlBarPayload = (
  payload: unknown,
): payload is DocumentUrlForUrlBarPayload => {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }

  const { requestId, url, title } = payload as Record<string, unknown>;

  return (
    typeof requestId === 'string' &&
    requestId.length > 0 &&
    typeof url === 'string' &&
    url.length > 0 &&
    (title === undefined || typeof title === 'string')
  );
};

/**
 * Chooses the document URL after a back/forward address-bar sync.
 *
 * Prefers the document URL when it shares an origin with the WebView
 * navigation URL, so SPA path updates still apply. Otherwise uses the
 * navigation URL. Returns null when that result would not be allowed to load.
 *
 * @param nativeUrl - URL from the WebView navigation event
 * @param pageReportedUrl - URL returned by the document-URL sync script
 * @returns The URL to show in the address bar, or `null` when it should not
 * be committed
 */
export const resolveCommittedDocumentUrl = (
  nativeUrl: string,
  pageReportedUrl: string,
): string | null => {
  const candidate = isSameOrigin(nativeUrl, pageReportedUrl)
    ? pageReportedUrl
    : nativeUrl;

  if (isDisallowedExplicitPort(candidate)) {
    return null;
  }

  return candidate;
};

/**
 * Validates url for browser
 *
 * Regular domains (e.g., google.com)
 * Localhost URLs (e.g., http://localhost:3000)
 * URLs with ports (e.g., http://localhost:1234)
 * HTTPS/HTTP protocols
 *
 * @param url - The url to validate
 * @returns
 */
export const isValidUrl = (url: URLParse<string>): boolean => {
  const urlPattern = /^(https?:\/\/)?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(\/\S*)?$/;
  try {
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      (urlPattern.test(url.origin) || url.hostname === 'localhost')
    );
  } catch {
    return false;
  }
};

/**
 * True for http(s) page URLs that can own a BackgroundBridge.
 * Blank, file, and other non-page navigations are excluded so a WebView
 * remount does not tear down the live provider.
 */
export const isHttpPageUrl = (url: string): boolean => {
  try {
    const parsed = new URLParse(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.origin) &&
      parsed.origin !== 'null'
    );
  } catch {
    return false;
  }
};

/**
 * An http(s) load starting at another origin than the live bridge's
 * disconnects it. Compares with the live bridge, not the committed page, so
 * overlapping navigations disconnect the bridge that is actually live.
 */
export const shouldDisconnectBridgeOnLoadStart = (
  loadUrl: string,
  liveBridgeUrl: string | undefined,
): boolean =>
  isHttpPageUrl(loadUrl) &&
  Boolean(liveBridgeUrl) &&
  !isSameOrigin(loadUrl, liveBridgeUrl as string);

/**
 * The origin to bind once a load passes the phishing check, or `undefined` to
 * keep a live bridge of that origin. A remounted WebView leaves the live
 * bridge's port dead, so it is rebound.
 */
export const getBridgeOriginForAllowedLoad = ({
  loadUrl,
  liveBridgeUrl,
  webViewRemounted,
}: {
  loadUrl: string;
  liveBridgeUrl: string | undefined;
  webViewRemounted: boolean;
}): string | undefined => {
  if (!isHttpPageUrl(loadUrl)) {
    return undefined;
  }
  const { origin } = new URLParse(loadUrl);
  if (!origin) {
    return undefined;
  }
  if (
    liveBridgeUrl &&
    isSameOrigin(liveBridgeUrl, origin) &&
    !webViewRemounted
  ) {
    return undefined;
  }
  return origin;
};

/**
 * A committed page keeps a bridge already bound to its origin when the load
 * started, so in-flight provider traffic survives commit.
 */
export const shouldBindBridgeOnCommit = (
  committedOrigin: string,
  liveBridgeUrl: string | undefined,
): boolean => !liveBridgeUrl || !isSameOrigin(liveBridgeUrl, committedOrigin);

/**
 * Back/forward to an http(s) page of another origin replaces the live bridge
 * before the document-URL handshake.
 */
export const shouldRebindBridgeOnBackForward = (
  nextUrl: string,
  liveBridgeUrl: string | undefined,
): boolean =>
  isHttpPageUrl(nextUrl) &&
  Boolean(liveBridgeUrl) &&
  !isSameOrigin(nextUrl, liveBridgeUrl as string);

/**
 * Commits URLs reported only through `onNavigationStateChange`: Android
 * History API changes and cross-origin `location.href` updates without
 * `onLoadEnd`.
 */
export const shouldCommitOnNavigationStateChange = ({
  loading,
  url,
  resolvedUrl,
}: {
  loading: boolean;
  url: string | undefined;
  resolvedUrl: string;
}): boolean =>
  !loading &&
  Boolean(url) &&
  url !== resolvedUrl &&
  Boolean(new URLParse(url as string).origin);

/**
 * The frame URL is the origin passed with a provider message. Returns
 * `undefined` to drop the message while a load of another origin than the live
 * bridge's is in flight, or when the frame is not an http(s) page.
 */
export const getProviderMessageOrigin = ({
  frameUrl,
  loadingUrl,
  liveBridgeUrl,
}: {
  frameUrl: string;
  loadingUrl: string;
  liveBridgeUrl: string | undefined;
}): string | undefined => {
  if (
    isHttpPageUrl(loadingUrl) &&
    liveBridgeUrl &&
    !isSameOrigin(loadingUrl, liveBridgeUrl)
  ) {
    return undefined;
  }
  if (!isHttpPageUrl(frameUrl)) {
    return undefined;
  }
  return frameUrl;
};

/**
 * The message passed to BackgroundBridge: the page's fields, with the origin
 * set from the frame URL so a page cannot choose its own.
 */
export const buildProviderMessage = <Message extends object>(
  pageMessage: Message,
  frameOrigin: string,
): Omit<Message, 'origin'> & { origin: string } => ({
  ...pageMessage,
  origin: frameOrigin,
});

/**
 * Returns the origin a transaction deeplink opened from the browser is
 * attributed to. Only a request from the top frame of a resolved page, with no
 * cross-origin navigation in flight, gets that page's origin. Anything else
 * gets the in-app browser placeholder, which never holds permissions, so the
 * request is rejected downstream.
 *
 * @param options.isTopFrame - Whether the navigation came from the top frame.
 * A missing value is treated as unverified.
 * @param options.resolvedUrl - URL of the page currently shown
 * @param options.loadingUrl - URL of the navigation in flight, if any
 * @returns The page origin or `ORIGIN_IN_APP_BROWSER`
 */
export const getTransactionDeeplinkOrigin = ({
  isTopFrame,
  resolvedUrl,
  loadingUrl,
}: {
  isTopFrame?: boolean;
  resolvedUrl: string;
  loadingUrl: string;
}): string => {
  const unverifiedOrigin = AppConstants.DEEPLINKS.ORIGIN_IN_APP_BROWSER;

  if (isTopFrame !== true || !isHttpPageUrl(resolvedUrl)) {
    return unverifiedOrigin;
  }

  if (isHttpPageUrl(loadingUrl) && !isSameOrigin(loadingUrl, resolvedUrl)) {
    return unverifiedOrigin;
  }

  return new URLParse(resolvedUrl).origin;
};

/**
 * Checks if it is a ENS website
 */
export const isENSUrl = (urlToCheck: string, ensIgnoreList: string[]) => {
  const { hostname } = new URLParse(urlToCheck);
  const tld = hostname.split('.').pop();
  if (
    tld &&
    AppConstants.supportedTLDs.indexOf(
      tld.toLowerCase() as 'eth' | 'xyz' | 'test',
    ) !== -1
  ) {
    // Make sure it's not in the ignore list
    if (ensIgnoreList.indexOf(hostname) === -1) {
      return true;
    }
  }
  return false;
};

/**
 * Gets the url to be displayed to the user
 * For example, if it's ens then show [site].eth instead of ipfs url
 */
export const getMaskedUrl = (
  urlToMask: string,
  sessionENSNames: SessionENSNames,
) => {
  if (!urlToMask) return urlToMask;
  let replace = null;
  if (urlToMask.startsWith(AppConstants.IPFS_DEFAULT_GATEWAY_URL)) {
    replace = (key: string) =>
      `${AppConstants.IPFS_DEFAULT_GATEWAY_URL}${sessionENSNames[key].hash}/`;
  } else if (urlToMask.startsWith(AppConstants.IPNS_DEFAULT_GATEWAY_URL)) {
    replace = (key: string) =>
      `${AppConstants.IPNS_DEFAULT_GATEWAY_URL}${sessionENSNames[key].hostname}/`;
  } else if (urlToMask.startsWith(AppConstants.SWARM_DEFAULT_GATEWAY_URL)) {
    replace = (key: string) =>
      `${AppConstants.SWARM_DEFAULT_GATEWAY_URL}${sessionENSNames[key].hash}/`; //TODO: This was SWARM_GATEWAY_URL before, it was broken, understand what it does
  }

  if (replace) {
    const key = Object.keys(sessionENSNames).find((ens) =>
      urlToMask.startsWith(ens),
    );
    if (key) {
      urlToMask = urlToMask.replace(
        replace(key),
        `https://${sessionENSNames[key].hostname}/`,
      );
    }
  }
  return urlToMask;
};
