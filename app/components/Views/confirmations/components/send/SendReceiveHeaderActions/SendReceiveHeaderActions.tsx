import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  IconName,
} from '@metamask/design-system-react-native';

import CapsuleGlass, {
  CAPSULE_ITEM_HIT_SLOP,
} from '../../../../../../component-library/components-temp/CapsuleGlass';
import Routes from '../../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { navigateWithDetails } from '../../../../../../util/navigation/navUtils';
import {
  createQRScannerNavDetails,
  QRTabSwitcherScreens,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../../../QRTabSwitcher';

// Transparent background so the glass material stays visible.
const HEADER_ICON_BUTTON_CLASS = 'bg-transparent';

export const SendReceiveHeaderActionsIds = {
  CONTACTS_BUTTON: 'send-receive-header-contacts-button',
  SCAN_BUTTON: 'send-receive-header-scan-button',
};

/**
 * Right-side glass capsule for the Send / Receive headers: Contacts and Scan
 * icon buttons grouped in a single CapsuleGlass pill.
 */
const SendReceiveHeaderActions = () => {
  const navigation = useNavigation<AppNavigationProp>();

  const handleContactsPress = useCallback(() => {
    navigation.navigate(Routes.SETTINGS.CONTACTS);
  }, [navigation]);

  const handleScanPress = useCallback(() => {
    navigateWithDetails(
      { navigate: navigation.navigate },
      createQRScannerNavDetails({
        initialScreen: QRTabSwitcherScreens.Scanner,
        disableTabber: true,
      }),
    );
  }, [navigation]);

  return (
    <CapsuleGlass className="px-2">
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
      >
        <ButtonIcon
          iconName={IconName.UserCircle}
          onPress={handleContactsPress}
          size={ButtonIconSize.Md}
          accessibilityLabel={strings('send.contacts')}
          testID={SendReceiveHeaderActionsIds.CONTACTS_BUTTON}
          hitSlop={CAPSULE_ITEM_HIT_SLOP}
          className={HEADER_ICON_BUTTON_CLASS}
        />
        <ButtonIcon
          iconName={IconName.Scan}
          onPress={handleScanPress}
          size={ButtonIconSize.Md}
          accessibilityLabel={strings('wallet.scan')}
          testID={SendReceiveHeaderActionsIds.SCAN_BUTTON}
          hitSlop={CAPSULE_ITEM_HIT_SLOP}
          className={HEADER_ICON_BUTTON_CLASS}
        />
      </Box>
    </CapsuleGlass>
  );
};

export default SendReceiveHeaderActions;
