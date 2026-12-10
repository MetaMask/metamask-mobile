import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';
import { useSelector } from 'react-redux';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { FlashList } from '@shopify/flash-list';

import { useStyles } from '../../../hooks/useStyles';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import {
  selectInternalAccountListSpreadByScopesByGroupId,
  selectInternalAccountsByGroupId,
} from '../../../../selectors/multichainAccounts/accounts';
import { IconName, toast } from '@metamask/design-system-react-native';
import MultichainAddressRow, {
  MULTICHAIN_ADDRESS_ROW_QR_BUTTON_TEST_ID,
} from '../../../../component-library/components-temp/MultichainAccounts/MultichainAddressRow';
import { AddressListIds } from './AddressList.testIds';
import {
  useParams,
  createNavigationDetails,
} from '../../../../util/navigation/navUtils';
import Routes from '../../../../constants/navigation/Routes';

import styleSheet from './styles';
import type { AddressListProps, AddressItem } from './types';
import ClipboardManager from '../../../../core/ClipboardManager';
import MultichainAccountsHeader from '../shared/MultichainAccountsHeader';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import SendReceiveHeaderActions from '../../confirmations/components/send/SendReceiveHeaderActions';
import { strings } from '../../../../../locales/i18n';
import { EVENT_NAME } from '../../../../core/Analytics/MetaMetrics.events';
import {
  getAddressListViewedAccountType,
  trackAddressListViewed,
} from '../../../../util/analytics/addressListViewedTracking';

export const createAddressListNavigationDetails =
  createNavigationDetails<AddressListProps>(
    Routes.MULTICHAIN_ACCOUNTS.ADDRESS_LIST,
  );

/**
 * AddressList component displays a list of addresses spread by scopes.
 *
 * @returns {JSX.Element} The rendered component.
 */
export const AddressList = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { styles } = useStyles(styleSheet, {});
  const { trackEvent, createEventBuilder } = useAnalytics();

  const { groupId, title, source, onLoad } = useParams<AddressListProps>();

  const hasCompletedLoadTraceRef = useRef(false);

  const completeLoadTrace = useCallback(() => {
    if (hasCompletedLoadTraceRef.current) {
      return;
    }

    hasCompletedLoadTraceRef.current = true;
    onLoad?.();
  }, [onLoad]);

  useFocusEffect(useCallback(() => completeLoadTrace, [completeLoadTrace]));

  useEffect(() => completeLoadTrace, [completeLoadTrace]);

  const selectInternalAccountsSpreadByScopes = useSelector(
    selectInternalAccountListSpreadByScopesByGroupId,
  );
  const internalAccountsSpreadByScopes =
    selectInternalAccountsSpreadByScopes(groupId);

  const selectInternalAccountsByGroup = useSelector(
    selectInternalAccountsByGroupId,
  );
  const internalAccounts = selectInternalAccountsByGroup(groupId);

  const hasTrackedViewRef = useRef(false);

  useEffect(() => {
    if (hasTrackedViewRef.current || !source) {
      return;
    }

    hasTrackedViewRef.current = true;

    trackAddressListViewed(trackEvent, createEventBuilder, {
      source,
      account_type: getAddressListViewedAccountType(internalAccounts),
    });
  }, [source, internalAccounts, trackEvent, createEventBuilder]);

  const renderAddressItem = useCallback(
    ({ item }: { item: AddressItem }) => {
      const copyAddressToClipboard = async () => {
        await ClipboardManager.setString(item.account.address);

        trackEvent(
          createEventBuilder(EVENT_NAME.ADDRESS_COPIED)
            .addProperties({
              location: 'address-list',
              chain_id_caip: item.scope,
              ...(source && { source }),
            })
            .build(),
        );
      };
      return (
        <MultichainAddressRow
          chainId={item.scope}
          networkName={item.networkName}
          address={item.account.address}
          accountType={item.account.type}
          copyParams={{
            callback: async () => {
              await copyAddressToClipboard();
              toast({
                title: strings('notifications.address_copied_to_clipboard'),
                hasNoTimeout: false,
                showCloseButton: false,
              });
            },
          }}
          icons={[
            {
              name: IconName.QrCode,
              callback: () => {
                navigation.navigate(
                  Routes.MODAL.MULTICHAIN_ACCOUNT_DETAIL_ACTIONS,
                  {
                    screen:
                      Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SHARE_ADDRESS_QR,
                    params: {
                      address: item.account.address,
                      networkName: item.networkName,
                      chainId: item.scope,
                      groupId,
                      location: 'address-list',
                      source,
                      account: item.account,
                    },
                  },
                );
              },
              testId: `${MULTICHAIN_ADDRESS_ROW_QR_BUTTON_TEST_ID}-${item.scope}`,
            },
          ]}
        />
      );
    },
    [navigation, groupId, source, trackEvent, createEventBuilder],
  );

  useLayoutEffect(() => {
    if (title) {
      navigation.setOptions({
        header: () => (
          <MultichainAccountsHeader
            title={title}
            onBack={() => navigation.goBack()}
            backButtonProps={{ testID: AddressListIds.GO_BACK }}
            endAccessory={<SendReceiveHeaderActions />}
            includesTopInset
          />
        ),
        headerShown: true,
      });
    }
  }, [navigation, title]);

  return (
    <View style={styles.safeArea}>
      <FlashList
        data={internalAccountsSpreadByScopes}
        keyExtractor={(item) => item.scope}
        renderItem={renderAddressItem}
        onLoad={completeLoadTrace}
      />
    </View>
  );
};
