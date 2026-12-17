// Price API page requests proxied through React Native.
//
// The WebView's own fetch skips the app's endpoint map, so in mainland China
// the Price API host is unreachable from here. RN fetches the page on its
// map-aware fetch and posts the result back via FETCH_OHLCV_PAGE_RESPONSE.

import { postToRN } from '../core/bridge';
import { registerHandler } from '../messages/handler';
import type { FetchOhlcvPageResponsePayload } from '../messages/contract';

/** Covers RN's fetch timeout plus the bridge round trip. */
export const OHLCV_PAGE_TIMEOUT_MS = 30_000;

export interface OhlcvPage {
  status: number;
  body: unknown;
}

interface PendingRequest {
  resolve: (page: OhlcvPage) => void;
  reject: (error: Error) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

let pendingRequests = new Map<string, PendingRequest>();
let requestSeq = 0;

/**
 * Asks RN to GET `url` and resolves with the status and parsed JSON body.
 * Rejects on transport failures, unparseable bodies and timeouts.
 */
export async function requestOhlcvPageFromRN(url: string): Promise<OhlcvPage> {
  if (!window.ReactNativeWebView) {
    throw new Error('OHLCV page bridge unavailable');
  }

  requestSeq += 1;
  const requestId = 'ohlcv-' + requestSeq;

  return new Promise<OhlcvPage>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('OHLCV page request timed out'));
    }, OHLCV_PAGE_TIMEOUT_MS);

    pendingRequests.set(requestId, { resolve, reject, timeoutId });
    postToRN('FETCH_OHLCV_PAGE_REQUEST', { requestId, url });
  });
}

export function handleFetchOhlcvPageResponse(
  payload: FetchOhlcvPageResponsePayload,
): void {
  if (!payload || typeof payload.requestId !== 'string') return;

  const pending = pendingRequests.get(payload.requestId);
  if (!pending) return;
  pendingRequests.delete(payload.requestId);
  clearTimeout(pending.timeoutId);

  if (typeof payload.error === 'string' || typeof payload.status !== 'number') {
    pending.reject(new Error(payload.error ?? 'OHLCV page request failed'));
    return;
  }

  pending.resolve({ status: payload.status, body: payload.body });
}

export function registerOhlcvPageProxyHandler(): void {
  registerHandler('FETCH_OHLCV_PAGE_RESPONSE', (payload) => {
    handleFetchOhlcvPageResponse(payload);
  });
}

export function __resetOhlcvPageProxyForTests(): void {
  pendingRequests.forEach((pending) => clearTimeout(pending.timeoutId));
  pendingRequests = new Map();
  requestSeq = 0;
}
