import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  selectMoneyDepositAssetsMeetingMinimumBalance,
  selectMoneyDepositPayTokens,
} from '../selectors/depositTokens';
import {
  buildQuickDepositStablecoinOption,
  type QuickDepositStablecoinOption,
} from '../utils/quickDepositStablecoins';
import { isMusdTokenOnChain } from '../../Earn/constants/musd';

export const useQuickDepositStablecoins = ({
  musdOnly = false,
}: { musdOnly?: boolean } = {}): QuickDepositStablecoinOption | undefined => {
  const assets = useSelector(selectMoneyDepositAssetsMeetingMinimumBalance);
  const supportedTokens = useSelector(selectMoneyDepositPayTokens);

  return useMemo(
    () =>
      buildQuickDepositStablecoinOption({
        assets: musdOnly
          ? assets.filter((asset) =>
              isMusdTokenOnChain(asset.address, asset.chainId),
            )
          : assets,
        supportedTokens,
      }),
    [assets, supportedTokens, musdOnly],
  );
};
