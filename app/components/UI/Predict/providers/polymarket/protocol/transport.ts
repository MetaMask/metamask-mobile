import type { Result } from '../../../types';
import type { ClobHeaders, OrderResponse } from '../types';
import { getPolymarketEndpoints } from '../utils';
import type { Permit2FeeAuthorization } from '../safe/types';
import type { PolymarketProtocolDefinition } from './definitions';
import type { ProtocolRelayerOrder } from './orderCodec';
import { fetchWithTimeout } from '../fetchWithTimeout';

export const DELAYED_CLOB_ORDER_STATUS = 'delayed';

export const UNFILLED_CLOB_ORDER_STATUSES = new Set([
  'unmatched',
  'canceled',
  'cancelled',
  'canceled_market_resolved',
  'invalid',
  'expired',
]);

export function isDelayedClobOrderStatus(status?: string): boolean {
  return status?.trim().toLowerCase() === DELAYED_CLOB_ORDER_STATUS;
}

export function isUnfilledClobOrderStatus(status?: string): boolean {
  const normalized = status?.trim().toLowerCase();
  return (
    normalized !== undefined && UNFILLED_CLOB_ORDER_STATUSES.has(normalized)
  );
}

export interface ClobOrderStatusResponse {
  id?: string;
  status?: string;
  size_matched?: string;
  original_size?: string;
  price?: string;
  side?: string;
}

export async function fetchClobOrderStatus({
  orderId,
  headers,
}: {
  orderId: string;
  headers: ClobHeaders;
}): Promise<ClobOrderStatusResponse | null> {
  const { CLOB_ENDPOINT } = getPolymarketEndpoints();
  const url = `${CLOB_ENDPOINT}/data/order/${encodeURIComponent(orderId)}`;
  const requestHeaders = normalizeRelayerHeaders(headers);

  const response = await fetchWithTimeout(url, {
    method: 'GET',
    headers: requestHeaders,
  });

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
