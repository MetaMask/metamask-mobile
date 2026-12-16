import { createSelector } from 'reselect';
import { selectChainId } from '../../selectors/networkController';
import {
  selectAllNftContracts,
  selectMultichainCollectiblesByEnabledNetworks,
} from '../../selectors/nftController';
import { selectSelectedInternalAccountAddress } from '../../selectors/accountsController';

export const isNftFetchingProgressSelector = (state) =>
  state.collectibles.isNftFetchingProgress;

export const collectibleContractsSelector = createSelector(
  selectSelectedInternalAccountAddress,
  selectChainId,
  selectAllNftContracts,
  (address, chainId, allNftContracts) =>
    allNftContracts[address]?.[chainId] || [],
);

/**
 * Multichain collectibles filtered by chain IDs. When addressesOverride is passed (e.g. all
 * addresses in the selected account group), aggregates NFTs from those addresses so that when
 * Solana is selected we still include NFTs keyed by EVM address. When preferredChainIds is
 * passed (e.g. from listPopularNetworks()), uses that list; otherwise falls back to
 * selectEnabledNetworksByNamespace.
 * @param {object} state - Redux state
 * @param {string[]} [preferredChainIds] - Optional chain IDs (CAIP-2 or Hex) to filter by; when omitted, uses enabled networks
 * @param {string[]} [addressesOverride] - Optional list of addresses to aggregate NFTs from; when omitted, uses selected account address only
 */
export const multichainCollectiblesByEnabledNetworksSelector =
  selectMultichainCollectiblesByEnabledNetworks;

export const SHOW_NFT_FETCHING_LOADER = 'SHOW_NFT_FETCHING_LOADER';
export const HIDE_NFT_FETCHING_LOADER = 'HIDE_NFT_FETCHING_LOADER';

const initialState = {
  isNftFetchingProgress: false,
};

const collectiblesFavoritesReducer = (state = initialState, action) => {
  switch (action.type) {
    case SHOW_NFT_FETCHING_LOADER: {
      return {
        ...state,
        isNftFetchingProgress: true,
      };
    }
    case HIDE_NFT_FETCHING_LOADER: {
      return {
        ...state,
        isNftFetchingProgress: false,
      };
    }
    default: {
      return state;
    }
  }
};

export const showNftFetchingLoadingIndicator = () => ({
  type: SHOW_NFT_FETCHING_LOADER,
});

export const hideNftFetchingLoadingIndicator = () => ({
  type: HIDE_NFT_FETCHING_LOADER,
});

export default collectiblesFavoritesReducer;
