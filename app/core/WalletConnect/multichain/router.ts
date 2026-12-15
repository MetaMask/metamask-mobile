import type { CaipAccountId, CaipChainId, Json } from '@metamask/utils';
import type { OriginMetadata } from '@metamask/snaps-sdk';
import {
  isDappTransactionErrorEnvelope,
  isDappTransactionMethod,
  trackDappTransactionFailed,
} from '@metamask/multichain-api-middleware';
import Engine from '../../Engine';
import { getWalletConnectSessionId } from '../wc-analytics';
import type { RpcMethod, RpcResponse, RpcSpec } from './types';

/**
 * The messenger shape `trackDappTransactionFailed` delivers the
 * `Dapp Transaction Failed` event through.
 */
type DappTransactionFailedMessenger = Parameters<
  typeof trackDappTransactionFailed
>[0];

/**
 * Build a Snap caller bound to one Snap RPC spec, routing each request
 * through the MultichainRoutingService.
 *
 * Failures of the transaction methods are reported once as
 * `Dapp Transaction Failed` before the original error or error envelope is
 * propagated unchanged.
 */
export function createSnapCaller<Spec extends RpcSpec<Spec>>() {
  return async <Method extends RpcMethod<Spec>>({
    origin,
    originMetadata,
    connectedAddresses,
    scope,
    requestId,
    request,
  }: {
    /**
     * Unspoofable identifier of the requesting WalletConnect session (the
     * wallet-generated channel id). Forwarded to the Snap as the request
     * origin so each session remains a distinct principal. Never pass the
     * dapp's self-reported URL or a shared transport-wide constant here.
     */
    origin: string;
    originMetadata: OriginMetadata;
    connectedAddresses: CaipAccountId[];
    scope: CaipChainId;
    requestId: number;
    request: { method: Method; params: Spec[Method]['params'] };
  }): Promise<RpcResponse<Spec, Method>> => {
    const isDappTransaction = isDappTransactionMethod(request.method);
    // Resolved lazily: only the emission sites need it, and every routed
    // request passes through here.
    const getMetricsOrigin = () =>
      resolveSessionMetricsOrigin(originMetadata.selfReportedOrigin, origin);

    try {
      const result = (await Engine.controllerMessenger.call(
        'MultichainRoutingService:handleRequest',
        {
          connectedAddresses,
          origin,
          originMetadata,
          scope,
          request: {
            jsonrpc: '2.0' as const,
            id: requestId,
            method: request.method,
            ...(request.params
              ? { params: request.params as Record<string, Json> | Json[] }
              : {}),
          },
        },
      )) as RpcResponse<Spec, Method>;

      if (
        isDappTransaction &&
        isDappTransactionErrorEnvelope(result as unknown as Json)
      ) {
        trackDappTransactionFailed(
          Engine.controllerMessenger as unknown as DappTransactionFailedMessenger,
          {
            origin: getMetricsOrigin(),
            scope,
            method: request.method,
            error: (result as unknown as { error: Json }).error,
          },
        );
      }

      return result;
    } catch (error) {
      if (isDappTransaction) {
        trackDappTransactionFailed(
          Engine.controllerMessenger as unknown as DappTransactionFailedMessenger,
          {
            origin: getMetricsOrigin(),
            scope,
            method: request.method,
            error,
          },
        );
      }
      throw error;
    }
  };
}

/**
 * Normalize a WalletConnect session's self-reported dapp URL into the origin
 * recorded on `Dapp Transaction Failed`.
 *
 * Only `scheme://host[:port]` is kept: the URL is dapp self-reported, so its
 * path, query, and fragment never reach analytics. A missing, unparsable, or
 * non-http(s) value falls back to the session's hashed `remote_session_id`
 * (`getWalletConnectSessionId`), the same non-identifying stand-in every
 * other WalletConnect analytics event uses, so the raw pairing topic / channel
 * id never enters analytics.
 *
 * @param selfReportedOrigin - The dapp URL self-reported in the session's peer
 * metadata, if any.
 * @param origin - The unspoofable channel id the session requests with.
 * @returns The URL origin, or the session's hashed id.
 */
function resolveSessionMetricsOrigin(
  selfReportedOrigin: string,
  origin: string,
): string {
  try {
    if (selfReportedOrigin) {
      const url = new URL(selfReportedOrigin);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    }
  } catch {
    // Unparsable URL: fall back to the hashed session id below.
  }
  return getWalletConnectSessionId(origin);
}
