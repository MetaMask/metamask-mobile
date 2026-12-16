import {
  createMethodMiddleware,
  type MethodHandler,
} from '@metamask/json-rpc-engine';
import type { Json, JsonRpcParams } from '@metamask/utils';

interface EthAccountsHooks {
  getAccounts: (origin: string) => string[];
}

/**
 * Handler for `eth_accounts`. Returns the accounts the requesting origin is
 * permitted to see, or an empty array if it has no permission.
 */
const ethAccountsHandler: MethodHandler<
  EthAccountsHooks,
  never,
  JsonRpcParams,
  Json,
  { origin: string }
> = {
  implementation: (req, res, _next, end, { getAccounts }) => {
    res.result = getAccounts(req.origin);
    return end();
  },
  hookNames: {
    getAccounts: true,
  },
};

/**
 * A collection of RPC method implementations that, for legacy reasons, MAY
 * precede our permissioning logic in the EIP-1193 JSON-RPC middleware
 * pipeline.
 *
 * @param hooks - The hooks required by the `eth_accounts` handler.
 * @returns A JSON-RPC middleware that handles `eth_accounts`.
 */
export const createEthAccountsMethodMiddleware = (hooks: EthAccountsHooks) =>
  createMethodMiddleware({
    handlers: { eth_accounts: ethAccountsHandler },
    hooks,
  });
