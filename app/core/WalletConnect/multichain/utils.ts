/**
 * Generic reusable utilities for the multichain WalletConnect layer.
 *
 * Keep chain-agnostic helpers here (CAIP transforms, proposal filtering,
 * account ordering, shared utility logic).
 *
 * Do not add adapter lookup/dispatch helpers here: those belong in
 * `helpers.ts`.
 */

/**
 * For these utilities, we base ourselves on the specifications from the proposal, and notably that
 * all chains in the namespace MUST contain the namespace prefix:
 * https://specs.walletconnect.com/2.0/specs/clients/sign/namespaces#16-all-chains-in-the-namespace-must-contain-the-namespace-prefix
 */
import {
  Caip25CaveatType,
  type Caip25CaveatValue,
  Caip25EndowmentPermissionName,
  getCaipAccountIdsFromCaip25CaveatValue,
} from '@metamask/chain-agnostic-permission';
import { PermissionDoesNotExistError } from '@metamask/permission-controller';
import { errorCodes, JsonRpcError } from '@metamask/rpc-errors';
import {
  type CaipAccountId,
  type CaipChainId,
  type KnownCaipNamespace,
  isObject,
  parseCaipAccountId,
  parseCaipChainId,
} from '@metamask/utils';
import type { SessionTypes } from '@walletconnect/types';
import { getSdkError } from '@walletconnect/utils';
import Engine from '../../Engine';
import DevLogger from '../../SDKConnect/utils/DevLogger';
import { getPermittedCaipChainIds } from '../../Permissions';
import type {
  NamespaceConfig,
  ProposalParamsLight,
  WalletConnectErrorResponse,
} from './types';

type NamespaceReferenceSource = Partial<ProposalParamsLight> & {
  namespaces?: SessionTypes.Struct['namespaces'];
};

/**
 * Unique set of top-level namespace names referenced anywhere in a proposal
 * or active session (`namespaces`, `optionalNamespaces`, `requiredNamespaces`).
 *
 * Both key forms are normalized to the top-level namespace name: bare
 * (`eip155`) and chain-scoped (`eip155:1` → `eip155`). Spread-merging only
 * loses values on key collisions, never keys themselves.
 */
export function getReferencedNamespaces(
  proposalOrSession: NamespaceReferenceSource,
): Set<string> {
  const allNamespaces = {
    ...(proposalOrSession.namespaces ?? {}),
    ...(proposalOrSession.optionalNamespaces ?? {}),
    ...(proposalOrSession.requiredNamespaces ?? {}),
  };
  return new Set(
    Object.keys(allNamespaces).map((key) =>
      key.includes(':') ? parseCaipChainId(key as CaipChainId).namespace : key,
    ),
  );
}

/**
 * Drop any namespace key the dapp never referenced (proposal) or the
 * session never referenced. WalletKit rejects `approveSession` /
 * `updateSession` payloads that advertise unreferenced namespaces.
 */
export function filterNamespaces({
  proposalOrSession,
  namespaces,
}: {
  proposalOrSession: NamespaceReferenceSource;
  namespaces: Record<string, NamespaceConfig>;
}): Record<string, NamespaceConfig> {
  const referenced = getReferencedNamespaces(proposalOrSession);
  const filtered: Record<string, NamespaceConfig> = {};
  for (const key of Object.keys(namespaces)) {
    if (referenced.has(key)) {
      filtered[key] = namespaces[key];
    }
  }
  return filtered;
}

/**
 * Collect every CAIP-2 chain id a proposal requested for a namespace.
 *
 * Dapps can target a namespace either via a top-level key (`<namespace>`)
 * with chains listed in `chains`, or via a chain-scoped key
 * (`<namespace>:<reference>`). Chains from both `requiredNamespaces` and
 * `optionalNamespaces` are merged; duplicates removed.
 */
export function collectRequestedChainsForNamespace({
  proposal,
  namespace,
}: {
  proposal: ProposalParamsLight;
  namespace: KnownCaipNamespace;
}): CaipChainId[] {
  const namespacePrefix = `${namespace}:`;
  const chains = new Set<CaipChainId>();

  for (const map of [
    proposal.requiredNamespaces ?? {},
    proposal.optionalNamespaces ?? {},
  ]) {
    for (const [key, config] of Object.entries(map)) {
      if (key === namespace) {
        for (const chain of config?.chains ?? []) {
          chains.add(chain as CaipChainId);
        }
        continue;
      }
      if (key.startsWith(namespacePrefix)) {
        chains.add(key as CaipChainId);
      }
    }
  }

  return Array.from(chains);
}

/**
 * True when a proposal or active session references the namespace in any form.
 */
export function doesProposalOrSessionIncludeNamespace({
  proposalOrSession,
  namespace,
}: {
  proposalOrSession: NamespaceReferenceSource;
  namespace: KnownCaipNamespace;
}): boolean {
  return getReferencedNamespaces(proposalOrSession).has(namespace);
}

/**
 * JSON-RPC error for a request on a chain the wallet does not serve over
 * WalletConnect (WalletConnect SDK `UNSUPPORTED_CHAINS`, 5100).
 */
export function createUnsupportedChainsError(
  message: string,
): JsonRpcError<undefined> {
  return new JsonRpcError(getSdkError('UNSUPPORTED_CHAINS').code, message);
}

/**
 * JSON-RPC error for a method the wallet does not serve over WalletConnect
 * (WalletConnect SDK `UNSUPPORTED_METHODS`, 5101).
 */
export function createUnsupportedMethodsError(
  message: string,
): JsonRpcError<undefined> {
  return new JsonRpcError(getSdkError('UNSUPPORTED_METHODS').code, message);
}

/**
 * Error sent to the dapp for a failed adapter request. JSON-RPC errors (e.g.
 * a Snap's 4001 user rejection) keep their code; anything else becomes an
 * internal error.
 */
export function toWalletConnectErrorResponse(
  error: unknown,
): WalletConnectErrorResponse {
  if (
    isObject(error) &&
    Number.isInteger(error.code) &&
    typeof error.message === 'string'
  ) {
    return { code: error.code as number, message: error.message };
  }
  return {
    code: errorCodes.rpc.internal,
    message:
      error instanceof Error && error.message
        ? error.message
        : 'Internal JSON-RPC error.',
  };
}

/**
 * CAIP-10 accounts currently granted to the channel by its CAIP-25
 * permission. Empty when the permission does not exist or cannot be read.
 */
export function getPermittedCaipAccountIds(channelId: string): CaipAccountId[] {
  try {
    const permissionCaveat = Engine.context.PermissionController?.getCaveat(
      channelId,
      Caip25EndowmentPermissionName,
      Caip25CaveatType,
    );
    if (!permissionCaveat) {
      return [];
    }
    return getCaipAccountIdsFromCaip25CaveatValue(
      permissionCaveat.value as Parameters<
        typeof getCaipAccountIdsFromCaip25CaveatValue
      >[0],
    );
  } catch (error) {
    if (!(error instanceof PermissionDoesNotExistError)) {
      DevLogger.log('[wc][multichain] failed to read permission caveat', error);
    }
    return [];
  }
}

/**
 * WalletConnect error for a proposal that REQUIRES chains, methods or events
 * of `namespace` the wallet does not support. Mirrors WalletKit's
 * `isConformingNamespaces` check on `approveSession`, so a proposal that
 * could never be approved is rejected before the user is prompted.
 */
export function getUnsupportedRequiredNamespaceError({
  proposal,
  namespace,
  supportedScopes,
  methods,
  events,
  normalizeChainIdInbound = (chainId) => chainId,
}: {
  proposal: ProposalParamsLight;
  namespace: KnownCaipNamespace;
  supportedScopes: ReadonlySet<CaipChainId>;
  methods: readonly string[];
  events: readonly string[];
  normalizeChainIdInbound?: (chainId: CaipChainId) => CaipChainId;
}): WalletConnectErrorResponse | undefined {
  const namespacePrefix = `${namespace}:`;
  for (const [key, config] of Object.entries(
    proposal.requiredNamespaces ?? {},
  )) {
    if (key !== namespace && !key.startsWith(namespacePrefix)) {
      continue;
    }
    const requiredChains =
      key === namespace ? (config?.chains ?? []) : [key as CaipChainId];
    if (
      requiredChains.some(
        (chain) =>
          !supportedScopes.has(normalizeChainIdInbound(chain as CaipChainId)),
      )
    ) {
      return getSdkError('UNSUPPORTED_CHAINS');
    }
    if ((config?.methods ?? []).some((method) => !methods.includes(method))) {
      return getSdkError('UNSUPPORTED_METHODS');
    }
    if ((config?.events ?? []).some((event) => !events.includes(event))) {
      return getSdkError('UNSUPPORTED_EVENTS');
    }
  }
  return undefined;
}

/**
 * Build a non-EVM namespace slice from the wallet's permitted CAIP chains and
 * accounts. Chain-specific adapters pass only their namespace, supported WC
 * methods/events, and optional outbound normalizers.
 */
export async function buildAdapterScopedPermissions({
  channelId,
  namespace,
  methods,
  events,
  supportedScopes,
  normalizeChainIdOutbound = (chainId) => chainId,
  normalizeAccountIdOutbound = (accountId) => accountId,
}: {
  channelId: string;
  namespace: KnownCaipNamespace;
  methods: readonly string[];
  events: readonly string[];
  supportedScopes?: ReadonlySet<CaipChainId>;
  normalizeChainIdOutbound?: (chainId: CaipChainId) => CaipChainId;
  normalizeAccountIdOutbound?: (accountId: CaipAccountId) => CaipAccountId;
}): Promise<NamespaceConfig | undefined> {
  const permittedChains = await getPermittedCaipChainIds(channelId);
  const namespaceChains = permittedChains.filter(
    (chain) =>
      chain.startsWith(`${namespace}:`) &&
      (!supportedScopes || supportedScopes.has(chain)),
  );

  if (namespaceChains.length === 0) {
    return undefined;
  }

  const permittedNamespaceAccounts = getPermittedCaipAccountIds(
    channelId,
  ).filter(
    (account) =>
      account.startsWith(`${namespace}:`) &&
      (!supportedScopes ||
        supportedScopes.has(parseCaipAccountId(account).chainId)),
  );

  if (permittedNamespaceAccounts.length === 0) {
    return undefined;
  }

  const sortedPermittedNamespaceAccounts = prioritizeSelectedCaipAccountIds(
    permittedNamespaceAccounts,
  );

  return {
    chains: namespaceChains.map((chain) => normalizeChainIdOutbound(chain)),
    methods: [...methods],
    events: [...events],
    accounts: sortedPermittedNamespaceAccounts.map((account) =>
      normalizeAccountIdOutbound(account),
    ),
  };
}

/**
 * Seed adapter-supported CAIP-2 scopes into the CAIP-25 caveat. When
 * `fallbackScope` is provided, unsupported requested scopes fall back to it;
 * when omitted, unsupported requested scopes are ignored without fallback.
 */
export function enrichCaveatValueForNamespace({
  proposal,
  caveatValue,
  namespace,
  supportedScopes,
  fallbackScope,
  normalizeChainIdInbound = (chainId) => chainId,
}: {
  proposal: ProposalParamsLight;
  caveatValue: Caip25CaveatValue;
  namespace: KnownCaipNamespace;
  supportedScopes: ReadonlySet<CaipChainId>;
  fallbackScope?: CaipChainId;
  normalizeChainIdInbound?: (chainId: CaipChainId) => CaipChainId;
}): Caip25CaveatValue {
  const requestedChains = collectRequestedChainsForNamespace({
    proposal,
    namespace,
  });

  if (requestedChains.length === 0) {
    return caveatValue;
  }

  const scopesToAdd = requestedChains
    .map((chain) => normalizeChainIdInbound(chain))
    .filter((chain) => supportedScopes.has(chain));

  const resolvedScopes =
    scopesToAdd.length > 0 ? scopesToAdd : fallbackScope ? [fallbackScope] : [];

  if (resolvedScopes.length === 0) {
    return caveatValue;
  }

  const extraOptionalScopes = Object.fromEntries(
    resolvedScopes.map((scope) => [scope, { accounts: [] }]),
  );

  return {
    ...caveatValue,
    optionalScopes: {
      ...caveatValue.optionalScopes,
      ...extraOptionalScopes,
    },
  };
}

/**
 * Selected address for a CAIP-2 chain, from AccountTree.
 *
 * Be careful, this address is not necessarily one that has been permitted.
 */
function getSelectedAddressByChainId({
  chainId,
}: {
  chainId: CaipChainId;
}): string | undefined {
  const { AccountTreeController } = Engine.context;
  const selectedAccountGroupAccounts =
    AccountTreeController.getAccountsFromSelectedAccountGroup();

  const matchingAccount = selectedAccountGroupAccounts.find((account) =>
    account.scopes.includes(chainId),
  );

  return matchingAccount?.address;
}

/**
 * Move the currently selected account to the front for each chain.
 */
export function prioritizeSelectedCaipAccountIds(
  caipAccountIds: CaipAccountId[],
): CaipAccountId[] {
  if (caipAccountIds.length < 2) {
    return [...caipAccountIds];
  }

  const inputIds = new Set(caipAccountIds);

  // get all chainIds
  const chainIds = new Set(
    caipAccountIds.map((id) => parseCaipAccountId(id).chainId),
  );

  // get all selected accounts for those chainIds
  const selectedAccountIds = Array.from(chainIds).map((chainId) => {
    const address = getSelectedAddressByChainId({ chainId });
    return address ? (`${chainId}:${address}` as CaipAccountId) : undefined;
  });

  // filter only selectedAccountIds already on the input list
  const authorizedSelectedAccountIds = selectedAccountIds.filter(
    (id): id is CaipAccountId => id !== undefined && inputIds.has(id),
  );

  // move selectedAccountIds to the front of the list
  return Array.from(
    new Set([...authorizedSelectedAccountIds, ...caipAccountIds]),
  );
}

/**
 * Convert a CAIP-2 chain id reference from hex to decimal, gated by
 * namespace. Idempotent; passthrough for non-matching namespaces.
 */
export function caipChainIdHexToDecimal(
  namespace: KnownCaipNamespace,
  caipChainId: CaipChainId,
): CaipChainId {
  const { namespace: ns, reference } = parseCaipChainId(caipChainId);
  if (ns !== namespace || !/^0x[0-9a-fA-F]+$/u.test(reference)) {
    return caipChainId;
  }
  return `${ns}:${parseInt(reference, 16)}` as CaipChainId;
}

/**
 * Convert a CAIP-2 chain id reference from decimal to hex, gated by
 * namespace. Idempotent; passthrough for non-matching namespaces and for
 * references that are neither decimal nor hex.
 */
export function caipChainIdDecimalToHex(
  namespace: KnownCaipNamespace,
  caipChainId: CaipChainId,
): CaipChainId {
  const { namespace: ns, reference } = parseCaipChainId(caipChainId);
  if (ns !== namespace || !/^\d+$/u.test(reference)) {
    return caipChainId;
  }
  return `${ns}:0x${parseInt(reference, 10).toString(16)}` as CaipChainId;
}

/**
 * Re-anchor a CAIP-10 account id on a hex→decimal chain id.
 */
export function caipAccountIdHexToDecimal(
  namespace: KnownCaipNamespace,
  caipAccountId: CaipAccountId,
): CaipAccountId {
  const { address, chainId } = parseCaipAccountId(caipAccountId);
  return `${caipChainIdHexToDecimal(namespace, chainId)}:${address}` as CaipAccountId;
}

/**
 * Re-anchor a CAIP-10 account id on a decimal→hex chain id.
 */
export function caipAccountIdDecimalToHex(
  namespace: KnownCaipNamespace,
  caipAccountId: CaipAccountId,
): CaipAccountId {
  const { address, chainId } = parseCaipAccountId(caipAccountId);
  return `${caipChainIdDecimalToHex(namespace, chainId)}:${address}` as CaipAccountId;
}
