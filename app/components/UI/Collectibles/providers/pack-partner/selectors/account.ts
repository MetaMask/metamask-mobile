import type { InternalAccount } from '@metamask/keyring-internal-api';
import { SolScope } from '@metamask/keyring-api';
import type { RootState } from '../../../../../../reducers';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import type { PackPartnerChainId } from '../utils/network';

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
