import { query } from '@metamask/controller-utils';
import EthQuery from '@metamask/eth-query';
import { createMethodMiddleware } from '@metamask/json-rpc-engine';
import {
  methodHandlers as multichainMethodHandlers,
  type MethodHandlerHooks as MultichainHandlerHooks,
} from '@metamask/multichain-api-middleware';
import type { MultichainApiMethodMiddlewareMessenger } from '../Engine/messengers/multichain-api-method-middleware-messenger';

import Engine from '../Engine';

export const UNSUPPORTED_RPC_METHODS = new Set([
  // This is implemented later in our middleware stack – specifically, in
  // eth-json-rpc-middleware – but our UI does not support it.
  'eth_signTransaction' as const,
]);

const onError = (error: unknown) => {
  if (process.env.METAMASK_DEBUG) {
    console.error(error);
  }
};

/**
 * Handles methods specific to the MultiChain API (e.g., `wallet_createSession`,
 * `wallet_invokeMethod`).
 *
 * The handlers resolve wallet interactions through the delegated actions on the
 * passed messenger. The `wallet_invokeMethod` handler unwraps EVM requests,
 * mutates `req` in place, and forwards them via `next()`, while routing
 * non-EVM requests through `MultichainRoutingService:handleRequest` itself.
 *
 * The `getMetricsOrigin` hook is carried locally until the core hook ships in
 * a release (mirrored by the yarn patch on the middleware package).
 *
 * @param messenger - The messenger the handlers resolve actions through.
 * @param hooks - The hooks required by the MultiChain API method handlers.
 * @returns A JSON-RPC middleware that handles MultiChain API methods.
 */
export const createMultichainApiMethodMiddleware = (
  messenger: MultichainApiMethodMiddlewareMessenger,
  hooks: MultichainHandlerHooks & {
    getMetricsOrigin?: (origin: string) => string;
  },
) =>
  createMethodMiddleware({
    handlers: multichainMethodHandlers,
    hooks,
    messenger,
    onError,
  });

export const polyfillGasPrice = async (
  method: string,
  origin: string,
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any[] = [],
) => {
  const networkClientId = Engine.controllerMessenger.call(
    'SelectedNetworkController:getNetworkClientIdForDomain',
    origin,
  );

  const networkClient = Engine.controllerMessenger.call(
    'NetworkController:getNetworkClientById',
    networkClientId,
  );

  const ethQuery = new EthQuery(networkClient.provider);

  const data = await query(ethQuery, method, params);

  if (data?.maxFeePerGas && !data.gasPrice) {
    data.gasPrice = data.maxFeePerGas;
  }

  return data;
};
export default {
  polyfillGasPrice,
};
