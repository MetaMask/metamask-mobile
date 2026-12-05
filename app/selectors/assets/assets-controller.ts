import { createSelector } from 'reselect';
import type { AccountGroupId } from '@metamask/account-api';
import {
  getAccountLoadingStatus,
  getIsAssetsBackgroundLoadingForSelectedAccountGroup,
  getIsAssetsLoadingForSelectedAccountGroup,
  getDefaultAssetsControllerState,
  type AssetsControllerState,
} from '@metamask/assets-controller';
import type { Hex } from '@metamask/utils';
import { RootState } from '../../reducers';
import { buildEvmCaip19AssetId } from '../../util/multichain/buildEvmCaip19AssetId';
import {
  buildAssetIdIndex,
  encodeEvmAssetId,
  type EvmAssetIdEncoder,
} from '../../util/transactions/payment-token';
import { selectAccountTreeControllerState } from '../multichainAccounts/accountTreeController';

const defaultState = getDefaultAssetsControllerState();

const getAssetsController = (state: RootState): AssetsControllerState =>
  state.engine?.backgroundState?.AssetsController ?? defaultState;

const getAssetsLoadingStatus = (
  state: RootState,
): AssetsControllerState['assetsLoadingStatus'] =>
  getAssetsController(state).assetsLoadingStatus;

const getAssetsBackgroundLoadingStatus = (
  state: RootState,
): AssetsControllerState['assetsBackgroundLoadingStatus'] =>
  getAssetsController(state).assetsBackgroundLoadingStatus;

const getSelectedGroupAccountIds = (
  accountTreeState: ReturnType<typeof selectAccountTreeControllerState>,
  selectedGroupId: AccountGroupId,
): string[] => {
  const wallets = accountTreeState?.accountTree?.wallets ?? {};
  for (const wallet of Object.values(wallets)) {
    const group = wallet?.groups?.[selectedGroupId];
    if (group?.accounts) {
      return group.accounts;
    }
  }
  return [];
};

export const selectIsAssetsLoadingForSelectedAccountGroup = createSelector(
  [getAssetsController, selectAccountTreeControllerState],
  getIsAssetsLoadingForSelectedAccountGroup,
);

/**
 * Whether the selected account group's initial (fast-lane) asset load has
 * settled, without waiting for slow background Snap/RPC fetches.
 *
 * Waits on `isAccountTreeSyncingInProgress` only before the account tree has
 * completed its first sync (`hasAccountTreeSyncingSyncedAtLeastOnce`), so
 * returning users are not blocked by routine Backup & Sync on Main mount.
 * Checks every account in the group explicitly so accounts whose loading status
 * is still `undefined` (e.g. non-EVM accounts not yet populated) cannot make
 * the group appear loaded early.
 *
 * @param state - Redux root state.
 * @returns True once the selected group's initial fast-lane load has settled.
 */
export const selectInitialAssetsHaveLoadedForSelectedAccountGroup =
  createSelector(
    [getAssetsLoadingStatus, selectAccountTreeControllerState],
    (assetsLoadingStatus, accountTreeState): boolean => {
      const selectedGroupId = accountTreeState?.selectedAccountGroup;
      const isInitialAccountTreeSyncInProgress =
        Boolean(accountTreeState?.isAccountTreeSyncingInProgress) &&
        !accountTreeState?.hasAccountTreeSyncingSyncedAtLeastOnce;

      if (!selectedGroupId || isInitialAccountTreeSyncInProgress) {
        return false;
      }

      const accountIds = getSelectedGroupAccountIds(
        accountTreeState,
        selectedGroupId,
      );

      // `#start()` can return early with no accounts/chains and never write a
      // status. Treat an empty group as settled so home does not stay on
      // skeletons for the whole session.
      if (accountIds.length === 0) {
        return true;
      }

      return accountIds.every(
        (accountId) =>
          getAccountLoadingStatus({ assetsLoadingStatus }, accountId) ===
          'loaded',
      );
    },
  );

/**
 * Whether the selected account group's complete asset load (initial fast lane
 * plus slow background Snap/RPC lane) has settled.
 *
 * @param state - Redux root state.
 * @returns True once initial and background loads have settled.
 */
export const selectAssetsHaveLoadedForSelectedAccountGroup = createSelector(
  [
    selectInitialAssetsHaveLoadedForSelectedAccountGroup,
    getAssetsBackgroundLoadingStatus,
    selectAccountTreeControllerState,
  ],
  (
    initialLoadHasSettled,
    assetsBackgroundLoadingStatus,
    accountTreeState,
  ): boolean => {
    if (!initialLoadHasSettled) {
      return false;
    }

    const backgroundLoadIsRunning =
      getIsAssetsBackgroundLoadingForSelectedAccountGroup(
        {
          assetsBackgroundLoadingStatus,
        },
        accountTreeState,
      );

    // Soft-gating in Tokens / balance UI shows real rows during background
    // work; this selector still waits on background so full-load callers do
    // not treat Snap/RPC-only wallets as empty too early.
    return !backgroundLoadIsRunning;
  },
);

export const getCustomAssets = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['customAssets'] =>
    assetsController?.customAssets ?? defaultState.customAssets,
);

export const getAssetsBalance = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['assetsBalance'] =>
    assetsController?.assetsBalance ?? defaultState.assetsBalance,
);

export const getAssetsInfo = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['assetsInfo'] =>
    assetsController?.assetsInfo ?? defaultState.assetsInfo,
);

export const getAssetsPrice = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['assetsPrice'] =>
    assetsController?.assetsPrice ?? defaultState.assetsPrice,
);

export const getAssetPreferences = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['assetPreferences'] =>
    assetsController?.assetPreferences ?? defaultState.assetPreferences,
);

export const getSelectedCurrency = createSelector(
  [getAssetsController],
  (assetsController): AssetsControllerState['selectedCurrency'] =>
    assetsController?.selectedCurrency ?? defaultState.selectedCurrency,
);

/**
 * Reconstructs the AssetsController state slice for balance aggregation.
 */
export const selectAssetsControllerStateForBalances = createSelector(
  [
    getAssetsInfo,
    getAssetsBalance,
    getAssetsPrice,
    getAssetPreferences,
    getCustomAssets,
    getSelectedCurrency,
  ],
  (
    assetsInfo,
    assetsBalance,
    assetsPrice,
    assetPreferences,
    customAssets,
    selectedCurrency,
  ): AssetsControllerState => ({
    assetsInfo,
    assetsBalance,
    assetsPrice,
    assetPreferences,
    customAssets,
    selectedCurrency,
  }),
);

export interface Erc20TokenMetadata {
  symbol?: string;
  decimals?: number;
}

/**
 * Resolves ERC-20 metadata (symbol, decimals) by chain and contract address.
 *
 * Reads `assetsInfo` directly rather than `selectAllTokens`: that selector is
 * derived from `assetsBalance`, so a token drops out of it as soon as its
 * balance does (e.g. after sending the full amount), while `assetsInfo` keeps
 * the metadata.
 */
export const selectErc20MetadataLookup = createSelector(
  [getAssetsInfo],
  (assetsInfo) => {
    const metadataByAssetId = new Map(
      Object.entries(assetsInfo).map(([assetId, metadata]) => [
        assetId.toLowerCase(),
        metadata,
      ]),
    );

    return (
      chainId: string,
      contractAddress: string,
    ): Erc20TokenMetadata | undefined => {
      const metadata = metadataByAssetId.get(
        buildEvmCaip19AssetId(contractAddress, chainId as Hex),
      );
      return metadata?.type === 'erc20'
        ? { symbol: metadata.symbol, decimals: metadata.decimals }
        : undefined;
    };
  },
);

/**
 * Encodes the CAIP-19 asset ID of an EVM token as keyed in `AssetsController`
 * state, for callers that select tokens by chain and address (configured,
 * persisted or required tokens). State is indexed once per `assetsInfo` change.
 */
export const selectEvmAssetIdEncoder = createSelector(
  [getAssetsInfo],
  (assetsInfo): EvmAssetIdEncoder => {
    const index = buildAssetIdIndex(assetsInfo);
    return (token) => encodeEvmAssetId(token, index);
  },
);
