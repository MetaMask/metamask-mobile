import type {
  FetchOhlcvPageRequest,
  FetchOhlcvPageResponse,
} from './AdvancedChart.types';

const OHLCV_PAGE_HOST = 'price.api.cx.metamask.io';
const OHLCV_PAGE_PATH_PREFIX = '/v3/ohlcv-chart/';
const OHLCV_PAGE_TIMEOUT_MS = 20_000;

/**
 * The WebView is untrusted chart content, so RN only proxies Price API OHLCV
 * pages. Anything else would turn the app's fetch (and the Cirrusway key the
 * endpoint map attaches) into an open proxy.
 */
export const isAllowedOhlcvPageUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.host === OHLCV_PAGE_HOST &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname.startsWith(OHLCV_PAGE_PATH_PREFIX)
    );
  } catch {
    return false;
  }
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'request_failed';

/**
 * Fetches a Price API OHLCV page on the app's fetch, which applies the
 * endpoint map, and shapes the result for FETCH_OHLCV_PAGE_RESPONSE.
 */
export async function fetchOhlcvPage({
  requestId,
  url,
}: FetchOhlcvPageRequest): Promise<FetchOhlcvPageResponse> {
  if (!isAllowedOhlcvPageUrl(url)) {
    return { requestId, error: 'url_not_allowed' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), OHLCV_PAGE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { requestId, status: response.status };
    }
    return { requestId, status: response.status, body: await response.json() };
  } catch (error) {
    return { requestId, error: errorMessage(error) };
  } finally {
    clearTimeout(timeoutId);
  }
}
