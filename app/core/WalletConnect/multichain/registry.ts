/**
 * Per-chain adapter registry for the WalletConnect non-EVM layer.
 *
 * To add a chain: create `multichain/<chain>/index.ts` exporting a
 * `ChainAdapter` named `<chain>Adapter`, then import and register it in the
 * feature-flag block below. No edits needed in the WC2 session classes.
 */

import type { KnownCaipNamespace } from '@metamask/utils';

import type { AnyChainAdapter } from './types';

import { solanaAdapter } from './solana';
import { tronAdapter } from './tron';

// Keyed by raw namespace string so lookups accept whatever a dapp proposal
// sent, which we don't trust upfront.
const adapters = new Map<string, AnyChainAdapter>();

function isAdapterEnabled(adapter: AnyChainAdapter): boolean {
  return adapter.isEnabled ? adapter.isEnabled() : true;
}

/**
 * Register a `ChainAdapter` under its CAIP-2 namespace.
 */
export function registerAdapter(adapter: AnyChainAdapter): void {
  adapters.set(adapter.namespace, adapter);
}

/**
 * Returns the adapter for a CAIP-2 namespace, if registered and enabled.
 */
export function getAdapter(namespace: string): AnyChainAdapter | undefined {
  const adapter = adapters.get(namespace);
  if (!adapter || !isAdapterEnabled(adapter)) {
    return undefined;
  }
  return adapter;
}

/**
 * Returns every registered, currently enabled adapter, in insertion order.
 */
export function getAllAdapters(): AnyChainAdapter[] {
  return Array.from(adapters.values()).filter(isAdapterEnabled);
}

/**
 * Returns the CAIP-2 namespace of every registered, currently enabled adapter.
 */
export function getAllRegisteredNamespaces(): KnownCaipNamespace[] {
  return getAllAdapters().map((adapter) => adapter.namespace);
}

/**
 * Whether an adapter is registered for the namespace, enabled or not.
 */
export function isAdapterRegistered(namespace: string): boolean {
  return adapters.has(namespace);
}

/**
 * Returns the CAIP-2 namespace of every registered adapter that is currently
 * disabled (e.g. its feature flag is off).
 */
export function getDisabledAdapterNamespaces(): KnownCaipNamespace[] {
  return Array.from(adapters.values())
    .filter((adapter) => !isAdapterEnabled(adapter))
    .map((adapter) => adapter.namespace);
}

registerAdapter(tronAdapter);
registerAdapter(solanaAdapter);
