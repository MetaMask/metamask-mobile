import type { CaipChainId } from '@metamask/utils';
import { getWalletConnectSessionId } from '../wc-analytics';
import type {
  MultichainEngineCaller,
  RpcMethod,
  RpcResponse,
  RpcSpec,
} from './types';

/**
 * Build a Snap caller bound to one Snap RPC spec, routing each mapped request
 * through the requesting connection's multichain engine.
 *
 * The engine is the standard CAIP-25 pipeline: `wallet_invokeMethod` on it
 * resolves the session's CAIP-25 scopes against the channel id, routes to the
 * MultichainRoutingService, and reports `Dapp Transaction Failed` for failed
 * transaction methods — exactly as it does for every other transport. The
 * Snap-visible request origin is stamped inside the engine by its origin
 * middleware (the unspoofable per-session channel id), and the analytics
 * origin is resolved by the engine's `getMetricsOrigin` hook.
 */
export function createSnapCaller<Spec extends RpcSpec<Spec>>() {
  return async <Method extends RpcMethod<Spec>>({
    scope,
    request,
    callMultichainEngine,
  }: {
    /**
     * The CAIP-2 scope the request was made on, in the Snap (internal) form
     * the CAIP-25 caveat and `wallet_invokeMethod` expect.
     */
    scope: CaipChainId;
    request: { method: Method; params: Spec[Method]['params'] };
    /**
     * Route the mapped request through the requesting connection's multichain
     * engine.
     */
    callMultichainEngine: MultichainEngineCaller;
  }): Promise<RpcResponse<Spec, Method>> =>
    callMultichainEngine({ scope, request });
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
export function resolveSessionMetricsOrigin(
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
