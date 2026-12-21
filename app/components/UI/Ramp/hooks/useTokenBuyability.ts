import { useMemo } from 'react';
import { isCaipChainId, isCaipAssetType } from '@metamask/utils';
import { Hex, isHexString } from '@metamask/byte-utils';
import { TokenI } from '../../Tokens/types';
import { useRampsTokens } from './useRampsTokens';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import parseRampIntent from '../utils/parseRampIntent';
import { getDecimalChainId } from '../../../../util/networks';

export interface UseTokenBuyabilityResult {
  isBuyable: boolean;
  isLoading: boolean;
}

interface UseTokensBuyabilityResult {
  buyabilityByTokenKey: Record<string, boolean>;
  isLoading: boolean;
}

interface BuyabilityTokenSource {
  assetId?: string;
  chainId?: string;
  tokenSupported?: boolean;
}

/**
 * Builds the CAIP-19 assetId for ERC-20 buyability matching.
 * Native tokens are matched by chain + slip44 in {@link getIsTokenBuyable}
 * (same as Tokens `getCaipAssetIdForToken` / Buy) — do not rebuild from
 * hex address here (Polygon `0x…1010` would look like an ERC-20).
 */
function buildRampAssetId(token: TokenI): string | undefined {
  try {
    if (token.isNative || token.isETH) {
      return undefined;
    }
    if (isCaipAssetType(token.address)) {
      return token.address;
    }
    return parseRampIntent({
      chainId: getDecimalChainId(token.chainId),
      address: token.address,
    })?.assetId;
  } catch {
    return undefined;
  }
}

function getTokenCaipChainId(token: TokenI): string {
  if (!token.chainId) {
    return 'unknown-chain';
  }

  if (isCaipChainId(token.chainId)) {
    return token.chainId;
  }

  if (isHexString(token.chainId)) {
    return toEvmCaipChainId(token.chainId as Hex);
  }

  return token.chainId;
}

export function getTokenBuyabilityKey(token: TokenI): string {
  const caipChainId = getTokenCaipChainId(token);
  return `${caipChainId}:${token.address.toLowerCase()}`;
}

function getIsTokenBuyable(
  token: TokenI,
  rampsTokens: BuyabilityTokenSource[] | null,
): boolean {
  if (!rampsTokens) {
    return false;
  }

  const chainId = getTokenCaipChainId(token);
  const assetId = buildRampAssetId(token);
  const isNative = token.isNative ?? false;

  const match = rampsTokens.find((rampToken) => {
    if (!rampToken.assetId) {
      return false;
    }

    if (isNative) {
      return (
        rampToken.chainId === chainId && rampToken.assetId.includes('/slip44:')
      );
    }

    return assetId
      ? rampToken.assetId.toLowerCase() === assetId.toLowerCase()
      : false;
  });

  return match?.tokenSupported ?? false;
}

/**
 * Hook that determines if tokens can be bought via ramp services.
 * Checks against the RampsController's token list.
 */
export const useTokensBuyability = (
  tokens: TokenI[],
): UseTokensBuyabilityResult => {
  const { tokens: controllerTokens, isLoading: controllerLoading } =
    useRampsTokens();

  const rampsTokens = controllerTokens?.allTokens;
  const buyabilityByTokenKey = useMemo(
    () =>
      tokens.reduce<Record<string, boolean>>((accumulator, token) => {
        const tokenKey = getTokenBuyabilityKey(token);
        accumulator[tokenKey] = getIsTokenBuyable(token, rampsTokens ?? null);
        return accumulator;
      }, {}),
    [tokens, rampsTokens],
  );

  return { buyabilityByTokenKey, isLoading: controllerLoading };
};

/**
 * Hook that determines if a token can be bought via ramp services.
 * Wrapper around useTokensBuyability for backwards compatibility.
 */
export const useTokenBuyability = (token: TokenI): UseTokenBuyabilityResult => {
  const memoizedTokens = useMemo(() => [token], [token]);

  const { buyabilityByTokenKey, isLoading } =
    useTokensBuyability(memoizedTokens);

  const tokenKey = getTokenBuyabilityKey(token);

  return { isBuyable: buyabilityByTokenKey[tokenKey] ?? false, isLoading };
};

export default useTokenBuyability;
