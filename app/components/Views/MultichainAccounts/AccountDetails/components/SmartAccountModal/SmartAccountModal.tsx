import { createWebviewNavDetails } from '../../../../../../util/navigation/webviewNavigation';
import React, { useLayoutEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { Box } from '../../../../../UI/Box/Box';
import { strings } from '../../../../../../../locales/i18n';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { isEvmAccountType } from '@metamask/keyring-api';
import { AlignItems, FlexDirection } from '../../../../../UI/Box/box.types';
import SmartAccountNetworkList from '../SmartAccountNetworkList/SmartAccountNetworkList';
import styleSheet from './SmartAccountModal.styles';
import { useStyles } from '../../../../../hooks/useStyles';
import {
  ParamListBase,
  RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';

// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { SwitchAccountModalSelectorIDs } from '../../../../../../components/Views/confirmations/components/modals/switch-account-type-modal/SwitchAccountModal.testIds';
import AppConstants from '../../../../../../core/AppConstants';
import { SMART_ACCOUNT_MODAL_TEST_IDS } from './SmartAccountModal.testIds';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';

interface RootNavigationParamList extends ParamListBase {
  SmartAccount: {
    account: InternalAccount;
  };
}

type SmartAccountModalProp = RouteProp<RootNavigationParamList, 'SmartAccount'>;

const SmartAccountModal = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const route = useRoute<SmartAccountModalProp>();
  const { account } = route.params;
  const { styles } = useStyles(styleSheet, {});
  const navigation = useNavigation<AppNavigationProp>();

  // Delay rendering NetworkList until after initial layout
  const [showNetworkList, setShowNetworkList] = useState(false);

  useLayoutEffect(() => {
    // Render network list after layout is stable
    const timer = setTimeout(() => setShowNetworkList(true), 50);
    return () => clearTimeout(timer);
  }, []);

  const handleLearnMore = () => {
    navigation.navigate(
      ...createWebviewNavDetails({
        url: AppConstants.URLS.SMART_ACCOUNTS,
        title: 'Smart Accounts',
      }),
    );
  };

  if (!isEvmAccountType(account.type)) {
    return null;
  }

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['left', 'right', 'bottom']}
      testID={SMART_ACCOUNT_MODAL_TEST_IDS.SAFE_AREA}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={strings('multichain_accounts.account_details.smart_account')}
        onBack={() => navigation.goBack()}
        backButtonProps={{
          testID: SwitchAccountModalSelectorIDs.SMART_ACCOUNT_BACK_BUTTON,
        }}
      />
      <View style={styles.container}>
        <View
          style={styles.contentContainer}
          testID={SMART_ACCOUNT_MODAL_TEST_IDS.CONTAINER}
        >
          <Box style={styles.cardContainer}>
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
              {strings('multichain_accounts.smart_account.title')}
            </Text>
            <Box
              style={styles.description}
              flexDirection={FlexDirection.Row}
              alignItems={AlignItems.flexStart}
            >
              <Text variant={TextVariant.BodyMd}>
                {strings('multichain_accounts.smart_account.description')}{' '}
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.InfoDefault}
                  onPress={handleLearnMore}
                >
                  {strings('multichain_accounts.smart_account.learn_more')}
                </Text>
              </Text>
            </Box>
            {showNetworkList && (
              <SmartAccountNetworkList address={account.address} />
            )}
          </Box>
        </View>
      </View>
    </SafeAreaView>
  );
};

export { SmartAccountModal };
