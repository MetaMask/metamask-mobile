import type { EIP5792Messenger } from '@metamask/eip-5792-middleware';
import { createSessionCapabilitiesCache } from '@metamask/multichain-api-middleware';
import type { Hex } from '@metamask/byte-utils';

import Engine from '../Engine';
import { store } from '../../store';
import { selectSmartTransactionsEnabled } from '../../selectors/smartTransactionsController';
import { isRelaySupported } from '../../util/transactions/transaction-relay';

/**
 * Builds the hooks object consumed by `@metamask/eip-5792-middleware`'s
 * `getCapabilities`. Shared between the EIP-5792 RPC middleware and the
 * multichain session `getCapabilities` hook so both compute capabilities
 * identically.
 *
 * @param targetAddress - The address capabilities are being computed for.
 * `getSendBundleSupportedChains` receives only chain IDs from the middleware,
 * so the address must be threaded in here; when omitted (the EIP-1193
 * middleware call site, which cannot know the per-request address at hook
 * build time), it falls back to the selected account — the historical
 * behavior.
 * @returns The getCapabilities hooks.
 */
export function buildGetCapabilitiesHooks(targetAddress?: Hex) {
  return {
    getDismissSmartAccountSuggestionEnabled: () =>
      Engine.context.PreferencesController.state
        .dismissSmartAccountSuggestionEnabled,
    getIsSmartTransaction: (chainId: Hex) =>
      selectSmartTransactionsEnabled(store.getState(), chainId),
    isRelaySupported,
    getSendBundleSupportedChains: async (chainIds: Hex[]) => {
      const address =
        targetAddress ??
        (Engine.context.AccountsController.getSelectedAccount().address as Hex);
      const isAtomicBatchSupportedResult =
        await Engine.context.TransactionController.isAtomicBatchSupported({
          address,
          chainIds,
        });
      return isAtomicBatchSupportedResult.reduce(
        (acc: Record<Hex, boolean>, { chainId, isSupported }) => ({
          ...acc,
          [chainId]: isSupported,
        }),
        {},
      );
    },
  };
}

/**
 * Cache backing the multichain session `getCapabilities` hook that hydrates
 * `sessionProperties.eip155Capabilities` on `wallet_createSession`,
 * `wallet_getSession` and `wallet_sessionChanged`. A cold entry waits for the
 * first computation so the initial `wallet_sessionChanged` carries the
 * capabilities. A direct `wallet_getCapabilities` request bypasses it and stays
 * authoritative.
 */
export const sessionCapabilities = createSessionCapabilitiesCache({
  getHooks: buildGetCapabilitiesHooks,
  // `getCapabilities` only calls actions, and the Engine messenger is not
  // available at module load, so resolve it on each call.
  // Only `messenger.call` is supported.
  messenger: {
    call: (...args: unknown[]) =>
      (Engine.controllerMessenger.call as (...a: unknown[]) => unknown)(
        ...args,
      ),
  } as unknown as EIP5792Messenger,
  waitOnCold: true,
});
