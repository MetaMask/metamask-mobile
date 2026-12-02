import {
  getCapabilities,
  type EIP5792Messenger,
} from '@metamask/eip-5792-middleware';
import { createSessionCapabilitiesCache } from '@metamask/multichain-api-middleware';
import { ALLOWED_BRIDGE_CHAIN_IDS } from '@metamask/bridge-controller';
import type { Hex } from '@metamask/utils';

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
    isAtomicBatchSupported:
      Engine.context.TransactionController.isAtomicBatchSupported.bind(
        Engine.context.TransactionController,
      ),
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
    isAuxiliaryFundsSupported: (chainId: Hex) =>
      (ALLOWED_BRIDGE_CHAIN_IDS as readonly Hex[]).includes(chainId),
  };
}

/**
 * Cache backing the multichain session `getCapabilities` hook that hydrates
 * `sessionProperties.eip155Capabilities` on `wallet_createSession`,
 * `wallet_getSession` and `wallet_sessionChanged`. It never waits on a cold
 * entry, so a slow computation cannot delay the session response. A direct
 * `wallet_getCapabilities` request bypasses it and stays authoritative.
 */
export const sessionCapabilities = createSessionCapabilitiesCache({
  computeCapabilities: ({ address, chainIds }) =>
    getCapabilities(
      buildGetCapabilitiesHooks(address as Hex),
      Engine.controllerMessenger as unknown as EIP5792Messenger,
      address as Hex,
      chainIds,
    ),
});
