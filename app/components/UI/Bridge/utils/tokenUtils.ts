import {
  CaipAssetType,
  CaipChainId,
  parseCaipAssetType,
  toCaipAssetType,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { EthScope } from '@metamask/keyring-api';
import {
  formatAddressToAssetId,
  formatChainIdToCaip,
  formatChainIdToHex,
  getNativeAssetForChainId,
  isNonEvmChainId,
} from '@metamask/bridge-controller';
import { zeroAddress } from 'ethereumjs-util';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import type { BridgeToken, IncludeAsset, PopularToken } from '../types';
import { getSwapDestToken } from './getSwapDestToken';
import { POLYGON_NATIVE_TOKEN } from '../constants/assets';
import { areAddressesEqual } from '../../../../util/address';
import { filterOutRwaTokens } from './filterOutRwaTokens';

export interface ApiTokenForBridgeToken {
  assetId: string;
  name?: string;
  symbol: string;
  decimals: number;
  iconUrl?: string;
}

/**
 * Normalizes chain-specific native token addresses to the zero address for the bridge flow.
 *
 * Some chains use a non-zero contract address for their native token
 * (e.g. Polygon uses 0x0000000000000000000000000000000000001010), but the bridge API
 * expects the zero address for all native assets.
 */
export const normalizeTokenAddress = (
  address: string,
  chainId: Hex | CaipChainId,
): string => {
  const isPolygonNativeToken =
    chainId === CHAIN_IDS.POLYGON && address === POLYGON_NATIVE_TOKEN;
  return isPolygonNativeToken ? zeroAddress() : address;
};

/**
 * Normalizes EVM ERC-20 CAIP-19 asset IDs for stable comparisons.
 *
 * ERC-20 addresses can arrive checksummed or mixed-case from different sources,
 * while non-EVM asset references may be case-sensitive. Only lowercase the
 * asset reference for `eip155:* / erc20:*` assets and leave everything else as-is.
 */
export function normalizeEvmAssetId(assetId: CaipAssetType): CaipAssetType {
  try {
    const { assetNamespace, assetReference, chain, chainId } =
      parseCaipAssetType(assetId);

    if (assetNamespace !== 'erc20' || !chainId.startsWith('eip155:')) {
      return assetId;
    }

    return toCaipAssetType(
      chain.namespace,
      chain.reference,
      assetNamespace,
      assetReference.toLowerCase(),
    );
  } catch {
    return assetId;
  }
}

/**
 * Creates a formatted native token object for the given chain ID
 */
export const getNativeSourceToken = (
  chainId: Hex | CaipChainId,
): BridgeToken => {
  const nativeAsset = getNativeAssetForChainId(chainId);

  // getNativeAssetForChainId returns zero address for non-EVM chains, we need the CAIP assetId to get balances properly for native asset
  const address = isNonEvmChainId(chainId)
    ? nativeAsset.assetId
    : nativeAsset.address;

  const formattedChainId = isNonEvmChainId(chainId)
    ? chainId
    : formatChainIdToHex(chainId);

  const nativeSourceTokenFormatted = {
    address,
    name: nativeAsset.name ?? '',
    symbol: nativeAsset.symbol,
    image: 'iconUrl' in nativeAsset ? nativeAsset.iconUrl || '' : '',
    decimals: nativeAsset.decimals,
    chainId: formattedChainId,
  };

  return nativeSourceTokenFormatted;
};

/**
 * Converts API tokens to BridgeTokens with proper address and chainId formatting
 * based on whether the chain is EVM or non-EVM.
 */
export const convertApiTokenToBridgeToken = <T extends ApiTokenForBridgeToken>(
  token: T,
  image?: string,
): BridgeToken & { assetId: CaipAssetType } => {
  const assetId = token.assetId as CaipAssetType;
  const { assetReference, chainId, assetNamespace } =
    parseCaipAssetType(assetId);
  const isNonEvm = isNonEvmChainId(chainId);
  const isNative = assetNamespace === 'slip44';

  let address: string;
  if (isNonEvm) {
    address = assetId;
  } else if (isNative) {
    address = zeroAddress();
  } else {
    address = assetReference;
  }

  const formattedChainId = isNonEvm ? chainId : formatChainIdToHex(chainId);
  const { iconUrl, ...tokenWithoutIconUrl } = token;

  return {
    ...tokenWithoutIconUrl,
    assetId,
    name: token.name ?? '',
    address,
    chainId: formattedChainId,
    image: image ?? iconUrl,
  } as BridgeToken & { assetId: CaipAssetType };
};

export const convertAPITokensToBridgeTokens = (
  apiTokens?: (PopularToken | IncludeAsset)[] | null,
): (BridgeToken & { assetId: CaipAssetType })[] =>
  (Array.isArray(apiTokens) ? apiTokens : []).map((token) =>
    convertApiTokenToBridgeToken(token),
  );

/**
 * Helper function to get default destination token, handling both hex and CAIP format chain IDs.
 *
 * Returns the chain-wide default from `DefaultSwapDestTokens`.
 * Use `getSwapDestToken` when you also know the source token address and want
 * to respect per-source overrides.
 */
export const getDefaultDestToken = (
  chainId: Hex | CaipChainId,
): BridgeToken | undefined => {
  // Try direct lookup first
  let token = getSwapDestToken(chainId);
  if (token) return token;

  // If chainId is CAIP format (e.g., "eip155:1"), convert to hex and try again
  if (typeof chainId === 'string' && chainId.includes(':')) {
    const chainIdFromCaip = chainId.split(':')[1];
    const hexChainId = `0x${parseInt(chainIdFromCaip, 10).toString(16)}` as Hex;
    token = getSwapDestToken(hexChainId);
    if (token) {
      // Return token with CAIP chainId to match the request format
      return { ...token, chainId };
    }
  }

  return undefined;
};

/**
 * Computes a default source/dest token pair to re-anchor a swap/bridge
 * selection on when it's found to be outside a set of enabled chains (e.g.
 * a token selected in an unrestricted flow that isn't supported by a
 * narrower one like Limit Order). Prefers Ethereum mainnet's ETH/mUSD pair
 * when Ethereum is part of the enabled chains, otherwise falls back to the
 * native token + configured default dest token of the first enabled chain.
 *
 * Returns `undefined` when there are no enabled chains to anchor on.
 */
export const getDefaultTokenPairForChains = (
  chainIds: CaipChainId[],
): { sourceToken: BridgeToken; destToken?: BridgeToken } | undefined => {
  if (chainIds.length === 0) {
    return undefined;
  }

  const fallbackChainId = chainIds.includes(EthScope.Mainnet)
    ? EthScope.Mainnet
    : chainIds[0];

  const sourceToken = getNativeSourceToken(fallbackChainId);
  // Look up the dest default using the source token's already-formatted
  // chainId (not the raw fallbackChainId) so both tokens end up in the
  // same chainId format (hex for EVM chains).
  const destTokenCandidate = getDefaultDestToken(sourceToken.chainId);
  const destToken =
    destTokenCandidate &&
    !areAddressesEqual(destTokenCandidate.address, sourceToken.address)
      ? destTokenCandidate
      : undefined;

  return { sourceToken, destToken };
};

/**
 * Checks if a token matches a search query by name, symbol, or address.
 * Returns true if no query is provided.
 */
export const tokenMatchesQuery = (
  token: BridgeToken,
  query: string,
): boolean => {
  if (!query) return true;
  const lowerQuery = query.toLowerCase();
  return (
    token.name?.toLowerCase().includes(lowerQuery) ||
    token.symbol.toLowerCase().includes(lowerQuery) ||
    token.address.toLowerCase().includes(lowerQuery)
  );
};

/**
 * Converts a BridgeToken to IncludeAsset format for the API.
 * Returns null if the token cannot be converted (invalid assetId).
 */
export const tokenToIncludeAsset = (
  token: BridgeToken,
): IncludeAsset | null => {
  const assetId = formatAddressToAssetId(token.address, token.chainId);
  if (!assetId) return null;

  return {
    ...token,
    assetId: isNonEvmChainId(token.chainId)
      ? assetId
      : (assetId.toLowerCase() as CaipAssetType),
    name: token.name ?? '',
  };
};

/**
 * Returns true when two bridge tokens are the same selectable asset.
 * Addresses are normalized (e.g. Polygon native 0x…1010 → 0x0) and compared
 * case-insensitively for EVM; chain IDs are normalized to CAIP format, so
 * same-address tokens on different chains are NOT considered identical.
 * Wallet mUSD and the Money account row share an on-chain address but differ
 * when `isMoneyToken` does not match.
 */
export const isSameBridgeToken = (
  tokenA: BridgeToken | undefined,
  tokenB: BridgeToken | undefined,
): boolean => {
  if (!tokenA || !tokenB) {
    return false;
  }

  if (
    !areAddressesEqual(
      normalizeTokenAddress(tokenA.address, tokenA.chainId),
      normalizeTokenAddress(tokenB.address, tokenB.chainId),
    )
  ) {
    return false;
  }

  if (
    formatChainIdToCaip(tokenA.chainId) !== formatChainIdToCaip(tokenB.chainId)
  ) {
    return false;
  }

  return Boolean(tokenA.isMoneyToken) === Boolean(tokenB.isMoneyToken);
};

export const isNetworkSupportedForNonMarketSwapTab = (
  chainId: BridgeToken['chainId'] | undefined,
  enabledChainIds: CaipChainId[],
): chainId is BridgeToken['chainId'] => {
  if (!chainId) {
    return false;
  }

  const caipChainId = formatChainIdToCaip(chainId);
  return !isNonEvmChainId(caipChainId) && enabledChainIds.includes(caipChainId);
};

export const isTokenSupportedForNonMarketSwapTab = (
  token: BridgeToken | undefined,
  enabledChainIds: CaipChainId[],
): token is BridgeToken =>
  Boolean(
    token &&
      isNetworkSupportedForNonMarketSwapTab(token.chainId, enabledChainIds) &&
      filterOutRwaTokens([token]).length === 1,
  );

/**
 * Returns true when a non-market swap tab (Limit or Recurring) supports both
 * tokens and can trade one for the other on a single network.
 */
export const isPairSupportedForNonMarketSwapTab = (
  sourceToken: BridgeToken | undefined,
  destToken: BridgeToken | undefined,
  enabledChainIds: CaipChainId[],
): boolean =>
  isTokenSupportedForNonMarketSwapTab(sourceToken, enabledChainIds) &&
  isTokenSupportedForNonMarketSwapTab(destToken, enabledChainIds) &&
  formatChainIdToCaip(sourceToken.chainId) ===
    formatChainIdToCaip(destToken.chainId) &&
  !isSameBridgeToken(sourceToken, destToken);
