import type { CaipChainId } from '@metamask/utils';
import type { Json } from '@metamask/type-utils';
import type {
  MultichainEngineCaller,
  RpcMethod,
  RpcResponse,
  RpcSpec,
} from './types';

/**
 * Analytics origin reported for WalletConnect sessions whose self-reported
 * dApp URL is missing, unparsable, or not http(s): a transport-wide constant,
 * so the `origin` property stays aggregatable and no per-session identifier
 * (channel id or hash of it) ever enters analytics.
 */
export const WALLETCONNECT_UNKNOWN_ORIGIN = 'walletconnect_unknown';

/**
 * Analytics origin reported for MetaMask Connect (MMSDK v2) connections whose
 * self-reported dApp URL is missing, unparsable, or not http(s): a
 * transport-wide constant, for the same reason.
 */
export const METAMASK_CONNECT_UNKNOWN_ORIGIN = 'metamask_connect_unknown';

/**
 * Build a Snap caller bound to one Snap RPC spec, routing each mapped request
 * through the requesting connection's multichain engine. That engine is the
 * standard CAIP-25 pipeline: `wallet_invokeMethod` on it resolves the
 * session's CAIP-25 scopes against the channel id, routes to the
 * MultichainRoutingService, and reports `Dapp Transaction Failed` for failed
 * transaction methods, exactly as for every other transport.
 *
 * @param args - The arguments.
 * @param args.scope - The CAIP-2 scope the request was made on.
 * @param args.request - The mapped Snap-spec request.
 * @param args.callMultichainEngine - Routes the mapped request through the
 * connection's multichain engine.
 * @returns The engine's response for the mapped request.
 */
export function createSnapCaller<Spec extends RpcSpec<Spec>>() {
  return async <Method extends RpcMethod<Spec>>({
    scope,
    request,
    callMultichainEngine,
  }: {
    scope: CaipChainId;
    request: { method: Method; params: Spec[Method]['params'] };
    callMultichainEngine: MultichainEngineCaller;
  }): Promise<RpcResponse<Spec, Method>> =>
    callMultichainEngine({ scope, request });
}

/**
 * Normalize a connection's self-reported dApp URL into the origin recorded on
 * `Dapp Transaction Failed`.
 *
 * Only `scheme://host[:port]` is kept: the URL is dApp self-reported, so its
 * path, query, and fragment never reach analytics. A missing, unparsable, or
 * non-http(s) value falls back to the given transport-wide constant, so the
 * `origin` property stays aggregatable and no per-session identifier (channel
 * id, connection id, or a hash of either) ever enters analytics.
 *
 * @param selfReportedOrigin - The dApp URL self-reported by the connection, if
 * any.
 * @param fallbackOrigin - The transport-wide constant to report when the URL
 * carries no usable http(s) origin.
 * @returns The URL origin, or the fallback constant.
 */
export function resolveSessionMetricsOrigin(
  selfReportedOrigin: string,
  fallbackOrigin: string,
): string {
  try {
    if (selfReportedOrigin) {
      const url = new URL(selfReportedOrigin);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    }
  } catch {
    // Unparsable URL: fall back to the transport constant below.
  }
  return fallbackOrigin;
}
