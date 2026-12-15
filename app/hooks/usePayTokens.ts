import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import {
  isCaipChainId,
  isStrictHexString,
  type CaipChainId,
  type Hex,
} from '@metamask/utils';
import type { RootState } from '../reducers';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../components/Views/confirmations/selectors/assets';

export function usePayTokens(allowedChainIds: readonly (Hex | CaipChainId)[]) {
  // MetaMask Pay uses these account assets before applying its EVM payment rules.
  const assets = useSelector((state: RootState) =>
    selectConfirmationAssetsWithBalanceByAccountGroupId(
      state,
      undefined,
      'USD',
    ),
  );
  return useMemo(() => {
    const allowedChains = new Set(
      allowedChainIds.map((chainId) => formatChainIdToCaip(chainId)),
    );

    return assets
      .flatMap((asset) => {
        const { assetId, chainId, balance, balanceInSelectedCurrencyAmount } =
          asset;

        if (
          !assetId ||
          (!isStrictHexString(chainId) && !isCaipChainId(chainId)) ||
          !allowedChains.has(formatChainIdToCaip(chainId)) ||
          !(Number(balance) > 0) ||
          balanceInSelectedCurrencyAmount === undefined ||
          !Number.isFinite(balanceInSelectedCurrencyAmount)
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
            tokenFiatAmount: balanceInSelectedCurrencyAmount,
          },
        ];
      })
      .sort((a, b) => b.tokenFiatAmount - a.tokenFiatAmount);
  }, [assets, allowedChainIds]);
}
