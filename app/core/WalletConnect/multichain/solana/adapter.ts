import { SolScope } from '@metamask/keyring-api';
import { type CaipChainId, KnownCaipNamespace } from '@metamask/utils';
import type { Caip25CaveatValue } from '@metamask/chain-agnostic-permission';

import { selectWalletConnectSolanaEnabled } from '../../../../selectors/featureFlagController/walletConnectSolana';
import { store } from '../../../../store';
import { createSnapCaller } from '../router';
import type {
  AdapterHandleRequestArgs,
  ChainAdapter,
  NamespaceConfig,
  ProposalParamsLight,
  RpcMethod,
  RpcResponse,
  WalletConnectErrorResponse,
} from '../types';
import {
  buildAdapterScopedPermissions,
  createUnsupportedChainsError,
  createUnsupportedMethodsError,
  enrichCaveatValueForNamespace,
  getUnsupportedRequiredNamespaceError as getUnsupportedRequiredNamespaceErrorForNamespace,
} from '../utils';
import {
  mapSignAndSendTransactionRequest,
  mapSignAndSendTransactionResponse,
  mapSignMessageRequest,
  mapSignMessageResponse,
  mapSignTransactionRequest,
  mapSignTransactionResponse,
} from './mapper';
import type { SolanaSnapSpec, SolanaWalletConnectSpec } from './types';

const callSolanaSnap = createSnapCaller<SolanaSnapSpec>();

/**
 * WalletConnect methods exposed for the Solana namespace.
 */
const SOLANA_METHODS: readonly RpcMethod<SolanaWalletConnectSpec>[] = [
  'solana_signTransaction',
  'solana_signAndSendTransaction',
  'solana_signMessage',
];

const SOLANA_EVENTS: readonly string[] = [];

/**
 * Solana scopes supported over WalletConnect: Mainnet only.
 */
const SUPPORTED_SOLANA_SCOPES = new Set<CaipChainId>([SolScope.Mainnet]);

/**
 * Runtime gate evaluated against Redux state at lookup/use time so the
 * adapter stays registered eagerly in `multichain/registry.ts` while remaining
 * hidden unless `walletConnectSolanaEnabled` is enabled.
 */
export function isEnabled(): boolean {
  const state = store.getState?.();
  if (!state?.engine?.backgroundState) {
    return false;
  }
  return selectWalletConnectSolanaEnabled(state);
}

/**
 * Seed Solana Mainnet scope into the CAIP-25 caveat when requested.
 *
 * Non-Mainnet Solana scopes (Devnet, Testnet, etc.) are omitted rather than
 * falling back to Mainnet, so dapps requesting only other Solana clusters do
 * not receive Mainnet permissions silently.
 */
export function enrichCaveatValue({
  proposal,
  caveatValue,
}: {
  proposal: ProposalParamsLight;
  caveatValue: Caip25CaveatValue;
}): Caip25CaveatValue {
  return enrichCaveatValueForNamespace({
    proposal,
    caveatValue,
    namespace: KnownCaipNamespace.Solana,
    supportedScopes: SUPPORTED_SOLANA_SCOPES,
  });
}

/**
 * Reject proposals that REQUIRE Solana chains other than Mainnet (including
 * the legacy `4sGjMW1s…` genesis id), or Solana methods/events the wallet
 * does not serve, since WalletKit would refuse to approve them anyway.
 */
export function getUnsupportedRequiredNamespaceError({
  proposal,
}: {
  proposal: ProposalParamsLight;
}): WalletConnectErrorResponse | undefined {
  return getUnsupportedRequiredNamespaceErrorForNamespace({
    proposal,
    namespace: KnownCaipNamespace.Solana,
    supportedScopes: SUPPORTED_SOLANA_SCOPES,
    methods: SOLANA_METHODS,
    events: SOLANA_EVENTS,
  });
}

/**
 * Build the Solana namespace slice from the wallet's permitted Mainnet chains
 * and accounts.
 */
export async function getScopedPermissions({
  channelId,
}: {
  channelId: string;
}): Promise<NamespaceConfig | undefined> {
  return buildAdapterScopedPermissions({
    channelId,
    namespace: KnownCaipNamespace.Solana,
    methods: SOLANA_METHODS,
    events: SOLANA_EVENTS,
    supportedScopes: SUPPORTED_SOLANA_SCOPES,
  });
}

/**
 * Handle a WalletConnect request for the Solana namespace by validating the
 * Mainnet scope and required signer(s), forwarding the mapped request through
 * `MultichainRoutingService` with `this.channelId` as `origin`, and mapping
 * the Snap response back to the WalletConnect format.
 */
export async function handleRequest({
  origin,
  originMetadata,
  connectedAddresses,
  scope,
  requestId,
  method,
  params,
}: AdapterHandleRequestArgs<SolanaWalletConnectSpec>): Promise<
  RpcResponse<SolanaWalletConnectSpec>
> {
  if (!SUPPORTED_SOLANA_SCOPES.has(scope)) {
    throw createUnsupportedChainsError(`Unsupported Solana scope: ${scope}`);
  }

  if (method === 'solana_signMessage') {
    const { request, signerAddress } = mapSignMessageRequest({
      connectedAddresses,
      scope,
      params,
    });
    const result = await callSolanaSnap({
      origin,
      originMetadata,
      connectedAddresses: [`${scope}:${signerAddress}`],
      scope,
      requestId,
      request,
    });

    return mapSignMessageResponse(result);
  }

  if (method === 'solana_signTransaction') {
    const { request, signerAddress } = mapSignTransactionRequest({
      connectedAddresses,
      scope,
      params,
    });
    const result = await callSolanaSnap({
      origin,
      originMetadata,
      connectedAddresses: [`${scope}:${signerAddress}`],
      scope,
      requestId,
      request,
    });

    return mapSignTransactionResponse({ result, signerAddress });
  }

  if (method === 'solana_signAndSendTransaction') {
    const { request, signerAddress } = mapSignAndSendTransactionRequest({
      connectedAddresses,
      scope,
      params,
    });
    const result = await callSolanaSnap({
      origin,
      originMetadata,
      connectedAddresses: [`${scope}:${signerAddress}`],
      scope,
      requestId,
      request,
    });

    return mapSignAndSendTransactionResponse(result);
  }

  throw createUnsupportedMethodsError(
    `WalletConnect Solana method ${String(method)} is not supported`,
  );
}

/**
 * `ChainAdapter` for Solana, registered in `multichain/registry.ts` and gated
 * at runtime by `walletConnectSolanaEnabled`.
 */
export const solanaAdapter: ChainAdapter<
  KnownCaipNamespace.Solana,
  SolanaWalletConnectSpec
> = {
  namespace: KnownCaipNamespace.Solana,
  redirectMethods: SOLANA_METHODS,
  approvedMethods: SOLANA_METHODS,
  isEnabled,
  getUnsupportedRequiredNamespaceError,
  enrichCaveatValue,
  getScopedPermissions,
  handleRequest,
};
