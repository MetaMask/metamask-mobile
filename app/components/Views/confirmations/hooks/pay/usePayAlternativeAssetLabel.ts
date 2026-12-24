import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  CaipAssetType,
  CaipChainId,
  KnownCaipNamespace,
  parseCaipAssetType,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { toHex } from '@metamask/controller-utils';
import { RootState } from '../../../../../reducers';
import { selectSingleTokenByAddressAndChainId } from '../../../../../selectors/tokensController';
import { useAssetMetadata } from '../../../../UI/Bridge/hooks/useAssetMetadata';
import { useNetworkName } from '../useNetworkName';

export interface PayAlternativeAssetLabel {
  chainName?: string;
  symbol?: string;
}

/**
 * Resolves the token symbol and chain name of an alternative source asset.
 *
 * The symbol is read from the tokens controller when the token has been
 * imported, otherwise fetched from the token API. Only EVM chain names are
 * resolved.
 *
 * @param assetId - CAIP-19 asset ID of the alternative source asset.
 * @returns The token symbol and chain name, if resolved.
 */
export function usePayAlternativeAssetLabel(
  assetId: CaipAssetType | undefined,
): PayAlternativeAssetLabel {
  const { caipChainId, chainId, tokenAddress } = useMemo(
    () => parseAssetId(assetId),
    [assetId],
  );

  const localSymbol = useSelector((state: RootState) =>
    chainId && tokenAddress
      ? selectSingleTokenByAddressAndChainId(state, tokenAddress, chainId)
          ?.symbol
      : undefined,
  );

  const { assetMetadata } = useAssetMetadata(
    assetId ?? '',
    Boolean(assetId) && !localSymbol,
    caipChainId,
  );

  const networkName = useNetworkName(chainId);

  return {
    // `useNetworkName` falls back to the chain ID when no name is known.
    chainName: networkName === chainId ? undefined : networkName,
    symbol: localSymbol ?? assetMetadata?.symbol,
  };
}

function parseAssetId(assetId: CaipAssetType | undefined): {
  caipChainId?: CaipChainId;
  chainId?: Hex;
  tokenAddress?: Hex;
} {
  if (!assetId) {
    return {};
  }

  try {
    const { assetNamespace, assetReference, chain, chainId } =
      parseCaipAssetType(assetId);

    if (chain.namespace !== KnownCaipNamespace.Eip155) {
      return { caipChainId: chainId };
    }

    return {
      caipChainId: chainId,
      chainId: toHex(chain.reference),
      tokenAddress:
        assetNamespace === 'erc20' ? (assetReference as Hex) : undefined,
    };
  } catch {
    return {};
  }
}
