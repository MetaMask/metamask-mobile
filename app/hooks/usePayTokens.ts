import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import {
  isCaipChainId,
  isStrictHexString,
  parseCaipAssetType,
} from '@metamask/utils';
import type { RootState } from '../reducers';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../components/Views/confirmations/selectors/assets';
import { selectSelectedSourceChainIds } from '../core/redux/slices/bridge';
import { createDeepEqualSelector } from '../selectors/util';

const selectSelectedSourceCaipChainIds = createDeepEqualSelector(
  [selectSelectedSourceChainIds],
  (chainIds) => chainIds.map((chainId) => formatChainIdToCaip(chainId)),
);

export function usePayTokens() {
  const allowedChainIds = useSelector(selectSelectedSourceCaipChainIds);
  const assets = useSelector((state: RootState) =>
    selectConfirmationAssetsWithBalanceByAccountGroupId(state, undefined),
  );
  return useMemo(() => {
    const allowedChains = new Set(allowedChainIds);

    return assets.flatMap((asset) => {
      const { assetId, caipAssetId, chainId, balance } = asset;
      const tokenBalance = Number(balance);

      if (
        !assetId ||
        !caipAssetId ||
        (!isStrictHexString(chainId) && !isCaipChainId(chainId)) ||
        !allowedChains.has(formatChainIdToCaip(chainId)) ||
        !Number.isFinite(tokenBalance) ||
        tokenBalance <= 0
      ) {
        return [];
      }

      const { assetNamespace } = parseCaipAssetType(caipAssetId);
      if (assetNamespace === 'erc721' || assetNamespace === 'erc1155') {
        return [];
      }

      return [
        {
          address: assetId,
          caipAssetId,
          chainId,
          balance,
          decimals: asset.decimals,
          image: asset.image,
          name: asset.name,
          symbol: asset.symbol,
          balanceFiat: asset.balanceInSelectedCurrency,
        },
      ];
    });
  }, [assets, allowedChainIds]);
}
