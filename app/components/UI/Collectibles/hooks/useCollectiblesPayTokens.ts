import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { isCaipChainId, isStrictHexString } from '@metamask/utils';
import { selectSelectedSourceChainIds } from '../../../../core/redux/slices/bridge';
import type { RootState } from '../../../../reducers';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../../../Views/confirmations/selectors/assets';

export function useCollectiblesPayTokens() {
  // MetaMask Pay uses these account assets before applying its EVM payment rules.
  const assets = useSelector((state: RootState) =>
    selectConfirmationAssetsWithBalanceByAccountGroupId(
      state,
      undefined,
      'USD',
    ),
  );
  const sourceChainIds = useSelector(selectSelectedSourceChainIds);

  return useMemo(() => {
    const sourceChains = new Set(
      sourceChainIds.map((chainId) => formatChainIdToCaip(chainId)),
    );

    return assets
      .flatMap((asset) => {
        const { assetId, chainId, balance, balanceInSelectedCurrencyAmount } =
          asset;

        if (
          !assetId ||
          (!isStrictHexString(chainId) && !isCaipChainId(chainId)) ||
          !sourceChains.has(formatChainIdToCaip(chainId)) ||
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
  }, [assets, sourceChainIds]);
}
