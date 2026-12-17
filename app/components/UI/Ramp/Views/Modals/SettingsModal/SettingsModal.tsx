import React, { useCallback, useRef, useState, useEffect } from 'react';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import {
  BottomSheet,
  IconName,
  toast,
  ToastSeverity,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { createNavigationDetails } from '../../../../../../util/navigation/navUtils';
import Routes from '../../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../../locales/i18n';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import Logger from '../../../../../../util/Logger';
import MenuItem from '../../../components/MenuItem';
import { useRampsProviders } from '../../../hooks/useRampsProviders';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import {
  getProviderToken,
  resetProviderToken,
} from '../../../utils/ProviderTokenVault';
import { PROVIDER_LINKS } from '../../../Aggregator/types';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';
import createWebviewNavDetails from '../../../../../Views/SimpleWebview/SimpleWebview.types';

/**
 * Transak native provider code. Provider ids are canonical (non-prefixed), so
 * `transak-native` matches both the native provider and its staging variant
 * (`transak-native-staging`).
 */
const TRANSAK_NATIVE_CODE = 'transak-native';

const isTransakNativeProvider = (providerId?: string): boolean =>
  providerId?.startsWith(TRANSAK_NATIVE_CODE) ?? false;

export const createSettingsModalNavDetails = createNavigationDetails(
  Routes.RAMP.MODALS.ID,
  Routes.RAMP.MODALS.BUILD_QUOTE_SETTINGS,
);

function SettingsModal() {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { selectedProvider, setSelectedProvider } = useRampsProviders();
  const [isAuthenticatedWithProvider, setIsAuthenticatedWithProvider] =
    useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    const checkAuthentication = async () => {
      // Only Transak supports native authentication/logout
      if (!isTransakNativeProvider(selectedProvider?.id)) {
        if (isMounted) {
          setIsAuthenticatedWithProvider(false);
        }
        return;
      }

      try {
        const tokenResponse = await getProviderToken();
        if (isMounted) {
          setIsAuthenticatedWithProvider(
            tokenResponse.success && !!tokenResponse.token?.accessToken,
          );
        }
      } catch {
        if (isMounted) {
          setIsAuthenticatedWithProvider(false);
        }
      }
    };

    checkAuthentication();

    return () => {
      isMounted = false;
    };
  }, [selectedProvider?.id]);

  const supportUrl = selectedProvider?.links?.find(
    (link) => link.name === PROVIDER_LINKS.SUPPORT,
  )?.url;

  const navigateToOrderHistory = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_SETTING_OPTION_CLICKED)
        .addProperties({
          option: 'View Order History',
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    sheetRef.current?.onCloseBottomSheet(() => {
      navigation.navigate(Routes.TRANSACTIONS_VIEW, {
        screen: Routes.TRANSACTIONS_VIEW,
        params: {
          redirectToOrders: true,
        },
      });
    });
  }, [navigation, trackEvent, createEventBuilder]);

  const handleContactSupport = useCallback(async () => {
    if (!supportUrl) return;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_SETTING_OPTION_CLICKED)
        .addProperties({
          option: 'Contact Support',
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    try {
      if (await InAppBrowser.isAvailable()) {
        sheetRef.current?.onCloseBottomSheet();
        await InAppBrowser.open(supportUrl);
      } else {
        // Navigate without closing the sheet first. If we called onCloseBottomSheet() here,
        // goBack would run after the close animation and pop the Webview screen off the
        // stack instead of the modal.
        navigation.navigate(...createWebviewNavDetails({ url: supportUrl }));
      }
    } catch (error) {
      Logger.error(error as Error, 'SettingsModal: Failed to open support URL');
    }
  }, [supportUrl, navigation, trackEvent, createEventBuilder]);

  const handleLogOut = useCallback(async () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_SETTING_OPTION_CLICKED)
        .addProperties({
          option: 'Log Out',
          location: 'Amount Input',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
    try {
      await resetProviderToken();
      setSelectedProvider(null);

      sheetRef.current?.onCloseBottomSheet();
      toast({
        title: strings(
          'fiat_on_ramp.build_quote_settings_modal.logged_out_success',
        ),
        severity: ToastSeverity.Success,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    } catch (error) {
      Logger.error(error as Error, 'Error logging out from provider:');
      toast({
        title: strings(
          'fiat_on_ramp.build_quote_settings_modal.logged_out_error',
        ),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    }
  }, [setSelectedProvider, trackEvent, createEventBuilder]);

  const handleClosePress = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  return (
    <BottomSheet ref={sheetRef} goBack={navigation.goBack}>
      <HeaderStandardGlass
        isFloating={false}
        isGlass={isGlassHeader}
        title={strings('fiat_on_ramp.build_quote_settings_modal.title')}
        onClose={handleClosePress}
      />
      <MenuItem
        iconName={IconName.Clock}
        title={strings(
          'fiat_on_ramp.build_quote_settings_modal.view_order_history',
        )}
        onPress={navigateToOrderHistory}
      />

      {supportUrl && (
        <MenuItem
          iconName={IconName.Sms}
          title={strings(
            'fiat_on_ramp.build_quote_settings_modal.contact_support',
          )}
          onPress={handleContactSupport}
        />
      )}

      {isAuthenticatedWithProvider && selectedProvider && (
        <MenuItem
          iconName={IconName.Logout}
          title={strings('fiat_on_ramp.build_quote_settings_modal.log_out', {
            provider: selectedProvider.name,
          })}
          onPress={handleLogOut}
        />
      )}
    </BottomSheet>
  );
}

export default SettingsModal;
