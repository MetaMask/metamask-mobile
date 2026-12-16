import type { CaipChainId } from '@metamask/utils';
import type {
  MultichainEngineCaller,
  RpcMethod,
  RpcResponse,
  RpcSpec,
} from './types';

/**
 * Build a Snap caller bound to one Snap RPC spec.
 *
 * Every mapped request is routed through the requesting connection's
 * multichain engine (`callMultichainEngine`, supplied by the session that
 * owns the engine) instead of the Engine's controller messenger. That engine
 * is the standard CAIP-25 pipeline: `wallet_invokeMethod` is handled by the
 * multichain API method middleware, which resolves the session's CAIP-25
 * scopes, routes to the MultichainRoutingService, and reports
 * `Dapp Transaction Failed` for failed transaction methods — exactly as it
 * does for every other transport.
 *
 * Failures propagate to the caller as thrown errors (JSON-RPC error responses
 * are re-thrown), so the session rejects the WalletConnect request the same
 * way it does for any other adapter failure.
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
