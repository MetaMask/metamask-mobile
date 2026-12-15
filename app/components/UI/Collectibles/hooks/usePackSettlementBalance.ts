import { useSelector } from 'react-redux';
import { isCaipAssetType } from '@metamask/utils';
import type { RootState } from '../../../../reducers';
import { getAssetsBalance } from '../../../../selectors/assets/assets-controller';
import { selectPackPartnerInternalAccount } from '../providers/pack-partner/selectors/account';
import { parseUsdcAmount } from '../providers/pack-partner/utils/format';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';

export function usePackSettlementBalance(assetId: string) {
  const settlement = getPackPartnerSettlement(assetId);

  return useSelector((state: RootState) => {
    if (!settlement || !isCaipAssetType(assetId)) return undefined;

    const account = selectPackPartnerInternalAccount(state, settlement.chainId);
    if (!account) return undefined;

    const balance = getAssetsBalance(state)[account.id]?.[assetId]?.amount;
    return parseUsdcAmount(typeof balance === 'string' ? balance : undefined);
  });
}
