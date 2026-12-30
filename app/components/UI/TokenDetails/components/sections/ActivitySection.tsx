import React, { memo } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { Box } from '@metamask/design-system-react-native';
import type { SupportedCaipChainId } from '@metamask/multichain-network-controller';
import NonEvmActivityRows from './NonEvmActivityRows';
import ActivityRows from './ActivityRows';
import EvmActivityFooter from './EvmActivityFooter';
import type { Hex } from '@metamask/utils';
import type { RootState } from '../../../../../reducers';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectSelectedInternalAccount } from '../../../../../selectors/accountsController';
import { selectEvmNetworkConfigurationsByChainId } from '../../../../../selectors/networkController';
import { selectBridgeHistoryForAccount } from '../../../../../selectors/bridgeStatusController';
import AssetDetailsActivityListItem from '../../../Transactions/AssetDetailsActivityListItem';
import { ActivityListItemRow } from '../../../ActivityListItemRow/ActivityListItemRow';
import { getActivityDetailsRoute } from '../../../../Views/ActivityList/getActivityDetailsRoute';
import Routes from '../../../../../constants/navigation/Routes';
import { useTokenTransactions } from '../../hooks/useTokenTransactions';
import { useTokenCaipAssetId } from '../../hooks/useTokenCaipAssetId';
import type { TokenDetailsRouteParams } from '../../constants/constants';

export {
  TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID,
  TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID,
  TOKEN_DETAILS_ACTIVITY_LOADING_MORE_TEST_ID,
  DEFAULT_INITIAL_VISIBLE_ROWS,
  ACTIVITY_EXPAND_STEP_ROWS,
} from './ActivityRows';

export interface ActivitySectionProps {
  token: TokenDetailsRouteParams;
  showSectionRule?: boolean;
  includeNonEvm?: boolean;
  showEvmFooter?: boolean;
}

const ActivitySection: React.FC<ActivitySectionProps> = ({
  token,
  showSectionRule = false,
  includeNonEvm = false,
  showEvmFooter = false,
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const chainId = token.chainId as Hex | undefined;
  const assetSymbol = token.symbol ?? '';

  const {
    transactions,
    submittedTxs,
    confirmedTxs,
    loading: isActivityLoading,
    bridgeArrivalTxs,
    selectedAddress,
    isNonEvmAsset,
  } = useTokenTransactions(token);

  const accountImportTime = useSelector(
    (state: RootState) =>
      selectSelectedInternalAccount(state)?.metadata.importTime,
  );
  const networkConfigurationsByChainId = useSelector(
    selectEvmNetworkConfigurationsByChainId,
  );
  const bridgeHistory = useSelector(selectBridgeHistoryForAccount);

  const caipAssetId = useTokenCaipAssetId(token);

  if (isNonEvmAsset) {
    return includeNonEvm ? (
      <NonEvmActivityRows
        token={token}
        transactions={transactions}
        address={selectedAddress}
        chainId={token.chainId as SupportedCaipChainId}
        bridgeArrivals={bridgeArrivalTxs}
        navigation={navigation}
        showSectionRule={showSectionRule}
      />
    ) : null;
  }

  return (
    <ActivityRows
      // A new account or token starts from the first screen of rows.
      key={`${selectedAddress}:${caipAssetId}`}
      token={token}
      transactions={transactions}
      submittedTxs={submittedTxs}
      confirmedTxs={confirmedTxs}
      chainId={chainId}
      caipAssetId={caipAssetId ?? undefined}
      selectedAddress={selectedAddress}
      assetSymbol={assetSymbol}
      isActivityLoading={isActivityLoading}
      showSectionRule={showSectionRule}
      footer={
        showEvmFooter ? (
          <EvmActivityFooter
            chainId={chainId}
            address={selectedAddress}
            navigation={navigation}
            networkConfigurations={networkConfigurationsByChainId}
          />
        ) : null
      }
      renderItem={({ item, index, transaction, isApiItem }) => {
        // Use API item rendering if explicitly marked as API or no transaction found
        if (isApiItem || !transaction) {
          return (
            <Box className="px-4">
              <ActivityListItemRow
                item={item}
                index={index}
                onPress={(pressedItem) => {
                  const detailsRoute = getActivityDetailsRoute(pressedItem);
                  if (detailsRoute) {
                    navigation.navigate(Routes.ACTIVITY_DETAILS, detailsRoute);
                  }
                }}
              />
            </Box>
          );
        }

        // Render local transaction
        return (
          <AssetDetailsActivityListItem
            transaction={transaction}
            index={index}
            assetSymbol={assetSymbol}
            chainId={chainId}
            tokenChainId={chainId}
            navigation={navigation}
            accountImportTime={accountImportTime}
            networkConfigurations={networkConfigurationsByChainId}
            bridgeHistory={bridgeHistory}
          />
        );
      }}
    />
  );
};

ActivitySection.displayName = 'ActivitySection';

export default memo(ActivitySection);
