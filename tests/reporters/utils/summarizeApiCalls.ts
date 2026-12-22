import type {
  ApiCallsSummary,
  ApiEndpointSummary,
  ApiKind,
  NetworkLogEntry,
} from '../types';
import { classifyApiCall } from './classifyApiCall';
import { sanitizeApiCallUrl } from './sanitizeApiCallUrl';

export const DEFAULT_TOP_ENDPOINTS = Number.POSITIVE_INFINITY;
const UNKNOWN_HOST = 'unknown';

function isFailedCall(call: NetworkLogEntry, kind: ApiKind): boolean {
  if (kind === 'proxy_tunnel') {
    return false;
  }
  const { status } = call;
  return typeof status !== 'number' || !(status >= 100) || status >= 400;
}

function getHost(sanitizedUrl: string): string {
  const authority = sanitizedUrl.split('/')[0];
  const hostWithPort = authority.slice(authority.lastIndexOf('@') + 1);
  const host = hostWithPort.replace(/:\d+$/u, '').toLowerCase();
  return host || UNKNOWN_HOST;
}

/**
 * Summarizes the network log captured for one scenario.
 *
 * When `apiCallsError` is set, capture failed: returns `status: 'error'` so
 * callers never mistake it for zero requests. When `apiCalls` is null and
 * there is no error, capture was not attempted: returns `null`. When
 * `apiCalls` is an array (including empty): returns `status: 'captured'`.
 *
 * Top endpoints list `app` requests first so noise (local mock server polls,
 * telemetry, OS traffic) cannot crowd them out if a caller passes a finite
 * `topN` cap. By default every endpoint is kept (`DEFAULT_TOP_ENDPOINTS = Infinity`)
 * so the sum of endpoint counts equals `total`.
 *
 * A call counts as failed when its status is >= 400 or is missing / 0, except
 * for `proxy_tunnel` entries (CONNECT / authority-only status 0), which are
 * TLS-intercepting proxy artifacts and not app failures.
 */
export function summarizeApiCalls(
  apiCalls: NetworkLogEntry[] | null | undefined,
  apiCallsError?: string | null,
  topN: number = DEFAULT_TOP_ENDPOINTS,
): ApiCallsSummary | null {
  if (apiCallsError) {
    return { status: 'error', error: apiCallsError };
  }

  if (!Array.isArray(apiCalls)) {
    return null;
  }

  const endpoints = new Map<string, ApiEndpointSummary>();
  const byHost = new Map<string, number>();
  const byKind: Partial<Record<ApiKind, number>> = {};
  const appEndpoints = new Set<string>();
  let failed = 0;
  let appTotal = 0;
  let appFailed = 0;

  for (const call of apiCalls) {
    const method = (call.method || 'GET').toUpperCase();
    const url = sanitizeApiCallUrl(call.url);
    const kind = classifyApiCall(method, url, call.status);
    const key = `${method} ${kind} ${url}`;
    const callFailed = isFailedCall(call, kind);

    const endpoint = endpoints.get(key) ?? {
      method,
      kind,
      url,
      count: 0,
      failed: 0,
    };
    endpoint.count += 1;
    if (callFailed) {
      endpoint.failed += 1;
      failed += 1;
    }
    endpoints.set(key, endpoint);

    byKind[kind] = (byKind[kind] ?? 0) + 1;

    if (kind === 'app') {
      appTotal += 1;
      appEndpoints.add(key);
      if (callFailed) {
        appFailed += 1;
      }
    }

    const host = getHost(url);
    byHost.set(host, (byHost.get(host) ?? 0) + 1);
  }

  const sortedHosts = [...byHost.entries()].sort(
    ([hostA, countA], [hostB, countB]) =>
      countB - countA || hostA.localeCompare(hostB),
  );

  const sortedEndpoints = [...endpoints.values()].sort(
    (a, b) =>
      Number(b.kind === 'app') - Number(a.kind === 'app') ||
      b.count - a.count ||
      a.url.localeCompare(b.url) ||
      a.method.localeCompare(b.method),
  );
  const topEndpoints = Number.isFinite(topN)
    ? sortedEndpoints.slice(0, topN)
    : sortedEndpoints;

  return {
    status: 'captured',
    total: apiCalls.length,
    unique: endpoints.size,
    duplicates: apiCalls.length - endpoints.size,
    failed,
    byHost: Object.fromEntries(sortedHosts),
    byKind,
    app: {
      total: appTotal,
      unique: appEndpoints.size,
      duplicates: appTotal - appEndpoints.size,
      failed: appFailed,
    },
    topEndpoints,
  };
}
