import type { InternalAccount } from '@metamask/keyring-internal-api';
import { SolScope } from '@metamask/keyring-api';
import type { AssetsControllerState } from '@metamask/assets-controller';
import { isCaipAssetType } from '@metamask/utils';
import type { RootState } from '../../../../../../reducers';
import { getAssetsBalance } from '../../../../../../selectors/assets/assets-controller';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import {
  getPackPartnerSettlement,
  type PackPartnerChainId,
} from '../utils/network';

/** Resolve the selected group's Solana address. Signing and balances request an exact chain. */
export const selectPackPartnerInternalAccount = (
  state: RootState,
  chainId?: PackPartnerChainId,
): InternalAccount | undefined => {
  const accountFor = selectSelectedInternalAccountByScope(state);
  return chainId
    ? accountFor(chainId)
    : (accountFor(SolScope.Mainnet) ?? accountFor(SolScope.Devnet));
};

/** Read the reviewed settlement token even when it is hidden in the portfolio. */
export const getPackPartnerUsdcAmount = (
  balances: AssetsControllerState['assetsBalance'],
  accountId: string | undefined,
  assetId: string | undefined,
): string | undefined =>
  accountId && isCaipAssetType(assetId)
    ? balances[accountId]?.[assetId]?.amount
    : undefined;

export const selectPackPartnerUsdcAmount = (
  state: RootState,
  assetId: string | undefined,
): string | undefined =>
  getPackPartnerUsdcAmount(
    getAssetsBalance(state),
    selectPackPartnerInternalAccount(
      state,
      getPackPartnerSettlement(assetId)?.chainId,
    )?.id,
    assetId,
  );
