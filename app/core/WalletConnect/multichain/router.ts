import type { CaipAccountId, CaipChainId, Json } from '@metamask/utils';
import type { OriginMetadata } from '@metamask/snaps-sdk';
import Engine from '../../Engine';
import {
  isNonEvmTransactionErrorEnvelope,
  isNonEvmTransactionMethod,
  trackNonEvmDappTransactionFailed,
} from '../../Analytics/dapp-transaction-failed-metrics';
import { getWalletConnectSessionId } from '../wc-analytics';
import type { RpcMethod, RpcResponse, RpcSpec } from './types';

/**
 * Build a Snap caller bound to one Snap RPC spec, routing each request
 * through the MultichainRoutingService.
 *
 * Failures of the transaction methods are reported once as
 * `Dapp Transaction Failed` before the original error or error envelope is
 * propagated unchanged. WalletConnect requests bypass the multichain API
 * middleware, which reports the same event for the requests it handles, so
 * this is the interim WalletConnect emission point until WalletConnect
 * requests are routed through the middleware.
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
    const isDappTransaction = isNonEvmTransactionMethod(request.method);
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
        isNonEvmTransactionErrorEnvelope(result as unknown as Json)
      ) {
        trackNonEvmDappTransactionFailed(Engine.controllerMessenger, {
          origin: getMetricsOrigin(),
          scope,
          method: request.method,
          error: (result as unknown as { error: Json }).error,
        });
      }

      return result;
    } catch (error) {
      if (isDappTransaction) {
        trackNonEvmDappTransactionFailed(Engine.controllerMessenger, {
          origin: getMetricsOrigin(),
          scope,
          method: request.method,
          error,
        });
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
