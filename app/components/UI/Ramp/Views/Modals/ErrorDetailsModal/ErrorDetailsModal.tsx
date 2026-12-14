import React, { useCallback, useRef } from 'react';
import { View, ScrollView, useWindowDimensions } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import { useNavigation } from '@react-navigation/native';
import type { AppStackNavigationProp } from '../../../../../../core/NavigationService/types';
import {
  BottomSheet,
  Button,
  ButtonBaseSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../hooks/useStyles';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../../util/navigation/navUtils';
import Routes from '../../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../../locales/i18n';
import Logger from '../../../../../../util/Logger';
import styleSheet from './ErrorDetailsModal.styles';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';
import createWebviewNavDetails from '../../../../../Views/SimpleWebview/SimpleWebview.types';

export interface ErrorDetailsModalParams {
  errorMessage: string;
  providerName?: string;
  providerSupportUrl?: string;
  showChangeProvider?: boolean;
  amount?: number;
}

export const createErrorDetailsModalNavDetails =
  createNavigationDetails<ErrorDetailsModalParams>(
    Routes.RAMP.MODALS.ID,
    Routes.RAMP.MODALS.ERROR_DETAILS,
  );

function ErrorDetailsModal() {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppStackNavigationProp>();
  const { height: screenHeight } = useWindowDimensions();
  const { styles } = useStyles(styleSheet, {
    screenHeight,
  });

  const {
    errorMessage,
    providerName,
    providerSupportUrl,
    showChangeProvider,
    amount,
  } = useParams<ErrorDetailsModalParams>();

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleContactSupport = useCallback(async () => {
    if (!providerSupportUrl) return;
    try {
      if (await InAppBrowser.isAvailable()) {
        handleClose();
        await InAppBrowser.open(providerSupportUrl);
      } else {
        handleClose();
        navigation.navigate(
          ...createWebviewNavDetails({
            url: providerSupportUrl,
            title: providerName,
          }),
        );
      }
    } catch (error) {
      Logger.error(
        error as Error,
        'ErrorDetailsModal: Failed to open support URL',
      );
    }
  }, [providerSupportUrl, providerName, handleClose, navigation]);

  const handleChangeProvider = useCallback(() => {
    navigation.replace(Routes.RAMP.MODALS.PROVIDER_SELECTION, { amount });
  }, [navigation, amount]);

  return (
    <BottomSheet ref={sheetRef} goBack={navigation.goBack}>
      <HeaderStandardGlass
        isFloating={false}
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{ testID: 'error-details-close-button' }}
      >
        <View style={styles.headerContainer}>
          <Icon
            name={IconName.Danger}
            size={IconSize.Md}
            color={IconColor.ErrorDefault}
          />
          <Text variant={TextVariant.HeadingMd}>
            {strings('deposit.errors.error_details_title')}
          </Text>
        </View>
      </HeaderStandardGlass>

      <ScrollView style={styles.scrollView}>
        <View style={styles.contentContainer}>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextDefault}
            style={styles.errorText}
          >
            {errorMessage}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.buttonContainer}>
        {showChangeProvider ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonBaseSize.Lg}
            onPress={handleChangeProvider}
            style={styles.button}
            isFullWidth
          >
            {strings('fiat_on_ramp.change_provider_button')}
          </Button>
        ) : null}
        {!showChangeProvider && providerName && providerSupportUrl ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonBaseSize.Lg}
            onPress={handleContactSupport}
            style={styles.button}
            isFullWidth
          >
            {strings('fiat_on_ramp.contact_provider_support', {
              provider: providerName,
            })}
          </Button>
        ) : null}
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonBaseSize.Lg}
          onPress={handleClose}
          style={styles.button}
          isFullWidth
        >
          {strings('fiat_on_ramp.got_it')}
        </Button>
      </View>
    </BottomSheet>
  );
}

export default ErrorDetailsModal;
