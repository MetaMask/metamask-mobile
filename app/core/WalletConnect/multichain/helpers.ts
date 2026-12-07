/**
 * Adapter access helpers for the multichain layer.
 *
 * This file must only contain helpers that access or dispatch to adapters by
 * chain/namespace (registry lookup, adapter hooks, adapter request routing).
 *
 * Do not add generic reusable utilities here: put them in `utils.ts`.
 */
import {
  KnownCaipNamespace,
  parseCaipChainId,
  type CaipChainId,
} from '@metamask/utils';
import type { Caip25CaveatValue } from '@metamask/chain-agnostic-permission';
import type { SessionTypes } from '@walletconnect/types';
import { getSdkError } from '@walletconnect/utils';
import DevLogger from '../../SDKConnect/utils/DevLogger';

import {
  getAllAdapters,
  getAdapter,
  getDisabledAdapterNamespaces,
  isAdapterRegistered,
} from './registry';
import type {
  AdapterHandleRequestArgs,
  NamespaceConfig,
  ProposalParamsLight,
  WalletConnectErrorResponse,
} from './types';
import { createUnsupportedChainsError, getReferencedNamespaces } from './utils';

/**
 * Run every adapter's `enrichCaveatValue` hook on the CAIP-25 caveat before
 * it is persisted. Failures are logged, never rethrown, so a single chain
 * cannot block session approval.
 */
export function enrichCaveatValueByAdapters({
  proposal,
  caveatValue,
}: {
  proposal: ProposalParamsLight;
  caveatValue: Caip25CaveatValue;
}): Caip25CaveatValue {
  let enrichedCaveatValue: Caip25CaveatValue = caveatValue;
  for (const adapter of getAllAdapters()) {
    try {
      enrichedCaveatValue =
        adapter.enrichCaveatValue?.({
          proposal,
          caveatValue: enrichedCaveatValue,
        }) ?? enrichedCaveatValue;
    } catch (err) {
      DevLogger.log(
        `[wc][multichain] enrichCaveatValue failed for ${adapter.namespace}`,
        err,
      );
    }
  }

  return enrichedCaveatValue;
}

/**
 * Merge sessionProperties contributed by every registered adapter. Forwarded
 * to `approveSession` so dapps can read adapter signals (e.g. Tron's
 * `tron_method_version`). Failures are logged, never rethrown.
 */
export function buildSessionPropertiesByAdapters({
  proposal,
}: {
  proposal: ProposalParamsLight;
}): Record<string, string> {
  let merged: Record<string, string> = {};
  for (const adapter of getAllAdapters()) {
    try {
      const props = adapter.getSessionProperties?.({ proposal });
      if (props) {
        merged = { ...merged, ...props };
      }
    } catch (err) {
      DevLogger.log(
        `[wc][multichain] getSessionProperties failed for ${adapter.namespace}`,
        err,
      );
    }
  }
  return merged;
}

/**
 * Build the namespace slice every registered adapter is willing to expose
 * for this channel, independent of what the dapp asked for.
 */
export async function getScopedPermissionsByAdapters(args: {
  channelId: string;
}): Promise<Record<string, NamespaceConfig>> {
  const namespaces: Record<string, NamespaceConfig> = {};
  for (const adapter of getAllAdapters()) {
    const config = await adapter.getScopedPermissions(args);
    if (config) {
      namespaces[adapter.namespace] = config;
    }
  }
  return namespaces;
}

/**
 * Dispatch inbound normalization to the adapter whose namespace matches the
 * given CAIP chain id. Returns the id unchanged when no adapter matches.
 */
export function normalizeCaipChainIdInboundByAdapter(
  caipChainId: CaipChainId,
): CaipChainId {
  const { namespace } = parseCaipChainId(caipChainId);
  for (const adapter of getAllAdapters()) {
    if (namespace === adapter.namespace) {
      return adapter.normalizeCaipChainIdInbound?.(caipChainId) ?? caipChainId;
    }
  }

  return caipChainId;
}

/**
 * Dispatch a WalletConnect request to the adapter for the scope's namespace.
 */
export async function handleRequestByAdapter({
  scope,
  ...args
}: AdapterHandleRequestArgs): Promise<unknown> {
  const { namespace } = parseCaipChainId(scope);
  const adapter = getAdapter(namespace);

  if (!adapter) {
    throw createUnsupportedChainsError(
      isAdapterRegistered(namespace)
        ? `WalletConnect support for ${namespace} is currently disabled`
        : `No WalletConnect adapter registered for ${namespace}`,
    );
  }

  return adapter.handleRequest({ ...args, scope });
}

/**
 * Error to reject a session proposal with before the user is prompted: the
 * proposal requires a non-EVM namespace no enabled adapter serves, or
 * requires chains, methods or events an adapter cannot approve.
 */
export function getUnsupportedProposalError({
  proposal,
}: {
  proposal: ProposalParamsLight;
}): WalletConnectErrorResponse | undefined {
  const requiredNamespaces = getReferencedNamespaces({
    requiredNamespaces: proposal.requiredNamespaces,
  });
  for (const namespace of requiredNamespaces) {
    if (namespace !== KnownCaipNamespace.Eip155 && !getAdapter(namespace)) {
      return getSdkError('UNSUPPORTED_NAMESPACE_KEY');
    }
  }

  for (const adapter of getAllAdapters()) {
    try {
      const error = adapter.getUnsupportedRequiredNamespaceError?.({
        proposal,
      });
      if (error) {
        return error;
      }
    } catch (err) {
      DevLogger.log(
        `[wc][multichain] getUnsupportedRequiredNamespaceError failed for ${adapter.namespace}`,
        err,
      );
    }
  }

  return undefined;
}

/**
 * Error to reject a session proposal with when the CAIP-25 caveat about to be
 * requested has no scope in any namespace the proposal references, i.e.
 * nothing the user could approve would produce a non-empty session.
 */
export function getUnapprovableProposalError({
  proposal,
  caveatValue,
}: {
  proposal: ProposalParamsLight;
  caveatValue: Caip25CaveatValue;
}): WalletConnectErrorResponse | undefined {
  const referencedNamespaces = getReferencedNamespaces(proposal);
  if (referencedNamespaces.size === 0) {
    return undefined;
  }

  const scopes = [
    ...Object.keys(caveatValue.requiredScopes),
    ...Object.keys(caveatValue.optionalScopes),
  ];
  const hasApprovableScope = scopes.some((scope) => {
    if (!scope.includes(':')) {
      return false;
    }
    const { namespace, reference } = parseCaipChainId(scope as CaipChainId);
    // `wallet:eip155` grants EVM accounts without a specific chain.
    const scopeNamespace = namespace === 'wallet' ? reference : namespace;
    return referencedNamespaces.has(scopeNamespace);
  });
  if (hasApprovableScope) {
    return undefined;
  }

  const servesAReferencedNamespace = Array.from(referencedNamespaces).some(
    (namespace) =>
      namespace === KnownCaipNamespace.Eip155 || Boolean(getAdapter(namespace)),
  );
  return getSdkError(
    servesAReferencedNamespace
      ? 'UNSUPPORTED_CHAINS'
      : 'UNSUPPORTED_NAMESPACE_KEY',
  );
}

/**
 * Namespaces of the session that belong to a registered but currently
 * disabled adapter. Carried over unchanged on `updateSession` so a disabled
 * feature flag does not permanently drop them from the session.
 */
export function getDisabledAdapterSessionNamespaces(
  sessionNamespaces: SessionTypes.Namespaces | undefined,
): Record<string, NamespaceConfig> {
  const carriedOver: Record<string, NamespaceConfig> = {};
  for (const namespace of getDisabledAdapterNamespaces()) {
    const sessionNamespace = sessionNamespaces?.[namespace];
    if (sessionNamespace) {
      carriedOver[namespace] = sessionNamespace as NamespaceConfig;
    }
  }
  return carriedOver;
}

/**
 * Whether the given method should redirect the user back to the dapp after
 * the wallet handles it.
 */
export function isRedirectMethodByAdapterChain({
  scope,
  method,
}: {
  scope: CaipChainId;
  method: string;
}): boolean {
  const { namespace } = parseCaipChainId(scope);
  const adapter = getAdapter(namespace);
  const redirectMethods = adapter?.redirectMethods ?? [];
  return redirectMethods.includes(method);
}
