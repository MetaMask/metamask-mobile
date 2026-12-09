import type { Result } from '../../../types';
import type { ClobHeaders, OrderResponse } from '../types';
import { getPolymarketEndpoints } from '../utils';
import type { Permit2FeeAuthorization } from '../safe/types';
import type { PolymarketProtocolDefinition } from './definitions';
import type { ProtocolRelayerOrder } from './orderCodec';
import { fetchWithTimeout } from '../fetchWithTimeout';

/**
 * `POST /order` insert statuses whose fill is not known yet. Markets with a
 * matching delay (`secondsDelay`, used on live sports markets) return
 * `delayed` with `"0"` fill amounts and match only after the delay;
 * `unmatched` means the delay ended without a match.
 */
const UNCONFIRMED_INSERT_STATUSES = new Set(['delayed', 'unmatched']);

/** `GET /data/order/{orderID}` statuses after which `size_matched` is final. */
const TERMINAL_ORDER_STATUSES = new Set([
  'matched',
  'canceled',
  'canceled_market_resolved',
  'invalid',
]);

/**
 * Whether a `POST /order` insert status leaves the fill unknown, so the order
 * has to be read back before reporting it.
 *
 * @param status - Insert status from the `POST /order` response.
 * @returns True for `delayed` and `unmatched`, case-insensitively.
 */
export function isUnconfirmedInsertStatus(status?: string): boolean {
  return (
    status !== undefined &&
    UNCONFIRMED_INSERT_STATUSES.has(status.trim().toLowerCase())
  );
}

/**
 * Whether a `GET /data/order/{orderID}` status is final, meaning the order can
 * no longer match and its `size_matched` is the whole fill.
 *
 * @param status - Order status from the `GET /data/order` response.
 * @returns True for `MATCHED`, `CANCELED`, `CANCELED_MARKET_RESOLVED` and
 * `INVALID`, case-insensitively.
 */
export function isTerminalOrderStatus(status?: string): boolean {
  return (
    status !== undefined &&
    TERMINAL_ORDER_STATUSES.has(status.trim().toLowerCase())
  );
}

/** Fields read from `GET /data/order/{orderID}`. */
export interface ClobOrderStatusResponse {
  id?: string;
  status?: string;
  /** Cumulative matched shares, as a decimal; kept after cancellation. */
  size_matched?: string;
  original_size?: string;
  /** Order limit price, as a decimal. */
  price?: string;
  side?: string;
}

/**
 * Reads an order by ID with L2 auth.
 *
 * @param params - Request parameters.
 * @param params.clobBaseUrl - CLOB host of the order's protocol.
 * @param params.orderId - Order ID returned by `POST /order`.
 * @param params.headers - L2 headers signed for `GET /data/order/{orderId}`.
 * @returns The order, or `null` when the CLOB answers 404.
 */
export async function fetchClobOrderStatus({
  clobBaseUrl,
  orderId,
  headers,
  timeoutMs,
}: {
  clobBaseUrl: string;
  orderId: string;
  headers: ClobHeaders;
  timeoutMs?: number;
}): Promise<ClobOrderStatusResponse | null> {
  const url = `${clobBaseUrl}/data/order/${encodeURIComponent(orderId)}`;

  const response = await fetchWithTimeout(
    url,
    { method: 'GET', headers },
    { timeoutMs },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch CLOB order status (HTTP ${response.status})`,
    );
  }

  const data = (await response.json()) as ClobOrderStatusResponse | null;
  return data ?? null;
}

function normalizeRelayerHeaders(headers: ClobHeaders): Record<string, string> {
  const normalizedHeaders: Record<string, string> = { ...headers };

  for (const [key, value] of Object.entries(headers)) {
    normalizedHeaders[key.replace(/_/gu, '-')] = value;
  }

  return normalizedHeaders;
}

export async function submitProtocolClobOrder({
  protocol,
  headers,
  clobOrder,
  feeAuthorization,
  executor,
  allowancesTx,
}: {
  protocol: Pick<PolymarketProtocolDefinition, 'transport'>;
  headers: ClobHeaders;
  clobOrder: ProtocolRelayerOrder;
  feeAuthorization?: Permit2FeeAuthorization;
  executor?: string;
  allowancesTx?: { to: string; data: string };
}): Promise<Result<OrderResponse>> {
  const { CLOB_RELAYER } = getPolymarketEndpoints();
  const url = `${CLOB_RELAYER}/order`;
  const requestHeaders = normalizeRelayerHeaders(headers);

  requestHeaders['Content-Type'] = 'application/json';
  requestHeaders['X-Clob-Version'] = protocol.transport.clobVersionHeader;

  const body = {
    ...clobOrder,
    ...(feeAuthorization ? { feeAuthorization } : {}),
    ...(executor ? { executor } : {}),
    ...(allowancesTx ? { allowancesTx } : {}),
  };

  try {
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(body),
    });

    if (response.status === 403) {
      return {
        success: false,
        error: 'You are unable to access this provider.',
      };
    }

    let responseData: OrderResponse | undefined;

    try {
      responseData = (await response.json()) as OrderResponse;
    } catch {
      responseData = undefined;
    }

    if (!response.ok || !responseData || responseData.success === false) {
      return {
        success: false,
        error: responseData?.errorMsg ?? response.statusText,
      };
    }

    return {
      success: true,
      response: responseData,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';

    return {
      success: false,
      error: `Failed to submit CLOB order: ${message}`,
    };
  }
}
