import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { isCaipChainId, isStrictHexString } from '@metamask/utils';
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
  // Price balances in the same currency as the pack totals and funds check.
  const assets = useSelector((state: RootState) =>
    selectConfirmationAssetsWithBalanceByAccountGroupId(
      state,
      undefined,
      'USD',
    ),
  );
  return useMemo(() => {
    const allowedChains = new Set(allowedChainIds);

    return assets
      .flatMap((asset) => {
        const {
          assetId,
          chainId,
          balance,
          balanceInSelectedCurrencyAmount: balanceUsd,
        } = asset;
        const tokenBalance = Number(balance);

        if (
          !assetId ||
          (!isStrictHexString(chainId) && !isCaipChainId(chainId)) ||
          !allowedChains.has(formatChainIdToCaip(chainId)) ||
          !Number.isFinite(tokenBalance) ||
          tokenBalance <= 0 ||
          balanceUsd === undefined ||
          !Number.isFinite(balanceUsd)
        ) {
          return [];
        }

        return [
          {
            address: assetId,
            chainId,
            balance,
            decimals: asset.decimals,
            image: asset.image,
            name: asset.name,
            symbol: asset.symbol,
            tokenFiatAmount: balanceUsd,
          },
        ];
      })
      .sort((a, b) => b.tokenFiatAmount - a.tokenFiatAmount);
  }, [assets, allowedChainIds]);
}
