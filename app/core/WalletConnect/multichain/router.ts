import type { CaipAccountId, CaipChainId, Json } from '@metamask/utils';
import type { OriginMetadata } from '@metamask/snaps-sdk';
import Engine from '../../Engine';
import { wrapHandleNonEvmRequestForOrigin } from '../../Analytics/dapp-transaction-failed-metrics';
import type { RpcMethod, RpcResponse, RpcSpec } from './types';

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
    const jsonRpcRequest = {
      jsonrpc: '2.0' as const,
      id: requestId,
      method: request.method,
      ...(request.params
        ? { params: request.params as Record<string, Json> | Json[] }
        : {}),
    };

    return wrapHandleNonEvmRequestForOrigin({
      // The metrics event reports the dapp's self-reported session URL
      // normalized to its origin, falling back to the 'unknown' sentinel; the
      // raw channel id never enters analytics (see `wc-analytics.ts` for the
      // same pairing-topic rule). The Snap keeps receiving the unspoofable
      // channel id as its origin.
      origin: resolveSessionMetricsOrigin(originMetadata.selfReportedOrigin),
      handleRequest: async ({ scope: requestScope, request: requestJsonRpc }) =>
        Engine.controllerMessenger.call(
          'MultichainRoutingService:handleRequest',
          {
            connectedAddresses,
            origin,
            originMetadata,
            scope: requestScope,
            request: requestJsonRpc,
          },
        ),
    })({ connectedAddresses, scope, request: jsonRpcRequest });
  };
}

/**
 * Recorded on `Dapp Transaction Failed` when a WalletConnect session carries
 * no usable self-reported dapp URL, matching the missing-dimension sentinel
 * the non-EVM `Send Failed` event uses.
 */
const UnknownSessionOrigin = 'unknown';

/**
 * Normalize a WalletConnect session's self-reported dapp URL into the origin
 * recorded on `Dapp Transaction Failed`.
 *
 * Only `scheme://host[:port]` is kept: the URL is dapp self-reported, so its
 * path, query, and fragment never reach analytics. A missing, unparsable, or
 * non-http(s) value falls back to {@link UnknownSessionOrigin} rather than the
 * session's channel id, whose raw value must not enter analytics.
 *
 * @param selfReportedOrigin - The dapp URL self-reported in the session's peer
 * metadata, if any.
 * @returns The URL origin, or the non-identifying sentinel.
 */
function resolveSessionMetricsOrigin(selfReportedOrigin: string): string {
  try {
    if (selfReportedOrigin) {
      const url = new URL(selfReportedOrigin);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    }
  } catch {
    // Unparsable URL: report the sentinel below.
  }
  return UnknownSessionOrigin;
}
