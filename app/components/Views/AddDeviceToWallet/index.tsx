import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxBackgroundColor,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  FontWeight,
  Text,
  TextColor,
  TextField,
  TextButton,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import FooterGlass from '../../../component-library/components-temp/FooterGlass';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import {
  QRTabSwitcherScreens,
  // eslint-disable-next-line import-x/no-restricted-paths
} from '../QRTabSwitcher';
import DeviceAdded from './DeviceAdded';
import SyncFailure from './SyncFailure';
import { useMessenger } from '../../../hooks/useMessenger';
import { RouteMessengerInstance } from './messenger';
import { showAddDeviceVerificationSheet } from '../../../core/QrSync/showAddDeviceVerificationSheet';
import { useAddDeviceResetToInstructionsListener } from '../../../core/QrSync/useAddDeviceResetToInstructionsListener';
import { useIsQrTabSwitcherOpen } from '../../../core/QrSync/useIsQrTabSwitcherOpen';
import { useQrSyncImportNavigation } from '../../../core/QrSync/useQrSyncImportNavigation';
import {
  QrSyncOperations,
  QrSyncSurfaces,
  QrSyncTelemetrySources,
  reportQrSyncFailure,
} from '../../../core/QrSync/qrSyncTelemetry';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import {
  selectQrSyncIsBusy,
  selectQrSyncIsSessionActive,
  selectQrSyncNeedsProvisioning,
  selectQrSyncPresentation,
  selectQrSyncShouldNavigateToImport,
  selectQrSyncShouldShowOtpSheet,
} from '../../../selectors/qrSyncController';
import { AddDeviceToWalletTestIds } from './AddDeviceToWallet.testIds';

const SettingsPathDescription = () => (
  <Text
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Medium}
    color={TextColor.TextAlternative}
  >
    {strings('app_settings.add_device.points.two_description_prefix')}{' '}
    <Text
      variant={TextVariant.BodySm}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextAlternative}
    >
      {strings('app_settings.add_device.points.two_description_path')}
    </Text>
  </Text>
);

const INSTRUCTIONS: {
  titleKey: string;
  descriptionKey?: string;
}[] = [
  {
    titleKey: 'app_settings.add_device.points.two_title',
  },
  {
    titleKey: 'app_settings.add_device.points.three_title',
    descriptionKey: 'app_settings.add_device.points.three_description',
  },
  {
    titleKey: 'app_settings.add_device.points.four_title',
    descriptionKey: 'app_settings.add_device.points.four_description',
  },
];

const AddDeviceToWallet = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const messenger = useMessenger<RouteMessengerInstance>();
  const [manualQrPayload, setManualQrPayload] = useState('');
  const [showDevQrInput, setShowDevQrInput] = useState(false);
  const hasOpenedVerificationSheetRef = useRef(false);
  const isScannerOpen = useIsQrTabSwitcherOpen();
  const presentation = useSelector(selectQrSyncPresentation);
  const shouldShowOtpSheet = useSelector(selectQrSyncShouldShowOtpSheet);
  const isBusy = useSelector(selectQrSyncIsBusy);
  const isSessionActive = useSelector(selectQrSyncIsSessionActive);
  const shouldNavigateToImport = useSelector(
    selectQrSyncShouldNavigateToImport,
  );
  const needsProvisioning = useSelector(selectQrSyncNeedsProvisioning);
  // Import and existing-user Phase C pop this screen while they still read
  // pending secrets and provisioning metadata.
  const shouldKeepQrSyncState = shouldNavigateToImport || needsProvisioning;

  const handleBack = useCallback(() => {
    // Cancel notifies the extension and clears local state immediately so
    // Waiting leaves device-linked presentation. Do not goBack while
    // device-linked — that only pops and can remount Waiting; cancel alone
    // returns this screen to instructions.
    if (presentation === 'device-linked' || isSessionActive) {
      Promise.resolve(messenger.call('QrSyncController:cancelSession')).catch(
        () => undefined,
      );
      if (presentation === 'device-linked') {
        return;
      }
    }
    navigation.goBack();
  }, [isSessionActive, messenger, navigation, presentation]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      if (shouldKeepQrSyncState) {
        return;
      }

      Promise.resolve(messenger.call('QrSyncController:resetState')).catch(
        () => undefined,
      );
    });

    return unsubscribe;
  }, [messenger, navigation, shouldKeepQrSyncState]);

  const showVerificationSheet = useCallback(() => {
    showAddDeviceVerificationSheet(navigation);
  }, [navigation]);

  useEffect(() => {
    if (!shouldShowOtpSheet || isScannerOpen) {
      hasOpenedVerificationSheetRef.current = false;
      return;
    }

    if (hasOpenedVerificationSheetRef.current) {
      return;
    }

    hasOpenedVerificationSheetRef.current = true;
    showVerificationSheet();
  }, [shouldShowOtpSheet, isScannerOpen, showVerificationSheet]);

  // When QRTabSwitcher is open (scan or waiting overlay), that screen owns
  // import navigation. Enabling both hooks caused double navigate(pop) on
  // SYNC_READY and "Maximum update depth exceeded".
  useQrSyncImportNavigation({
    enabled: !isScannerOpen,
    deferWhileScannerOpen: true,
    isScannerOpen,
  });

  useAddDeviceResetToInstructionsListener({
    enabled: !isScannerOpen,
  });

  const openQRScanner = useCallback(() => {
    if (isSessionActive) {
      Promise.resolve(messenger.call('QrSyncController:resetState')).catch(
        () => undefined,
      );
    }

    // Do not pass a messenger-bound onScanSuccess. QRTabSwitcher submits the
    // payload on its own live route messenger.
    navigation.navigate(Routes.QR_TAB_SWITCHER, {
      initialScreen: QRTabSwitcherScreens.Scanner,
      disableTabber: true,
      origin: Routes.ONBOARDING.ADD_DEVICE_TO_WALLET,
    });
  }, [messenger, navigation, isSessionActive]);

  const submitManualQrPayload = useCallback(async () => {
    const payload = manualQrPayload.trim();
    if (!payload) {
      return;
    }

    await messenger.call('QrSyncController:handleScannedQrPayload', payload);
  }, [manualQrPayload, messenger]);

  const triggerManualQrSubmit = useCallback(() => {
    submitManualQrPayload().catch((submitError: unknown) => {
      reportQrSyncFailure(submitError, {
        surface: QrSyncSurfaces.SCANNER,
        operation: QrSyncOperations.SUBMIT_SCANNED_PAYLOAD,
        source: QrSyncTelemetrySources.ADD_DEVICE_MANUAL_SUBMIT,
      });
    });
  }, [submitManualQrPayload]);

  const handleTryAgain = useCallback(() => {
    Promise.resolve(messenger.call('QrSyncController:resetState')).catch(
      () => undefined,
    );
  }, [messenger]);

  if (presentation === 'error' && !isScannerOpen) {
    return <SyncFailure onBack={handleBack} onTryAgain={handleTryAgain} />;
  }

  if (presentation === 'device-linked' && !isScannerOpen) {
    return <DeviceAdded onCancel={handleBack} />;
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={tw.style('flex-1 bg-default')}
      testID={AddDeviceToWalletTestIds.SCREEN}
    >
      <HeaderStandardGlass
        isFloating={false}
        isNativeHeaderEnabled
        includesTopInset
        onBack={handleBack}
      />
      <Box className="flex-1 pt-3">
        <TitleStandard
          className="mb-2 px-4"
          title={strings('app_settings.add_device.add_device_to_wallet')}
        />

        <Box className="mt-4 gap-5 px-4">
          {INSTRUCTIONS.map((instruction, index) => (
            <Box
              key={instruction.titleKey}
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Start}
              gap={3}
            >
              <Box
                backgroundColor={BoxBackgroundColor.BackgroundSection}
                alignItems={BoxAlignItems.Center}
                justifyContent={BoxJustifyContent.Center}
                className="size-8 shrink-0 rounded-full"
              >
                <Text
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Bold}
                  color={TextColor.TextDefault}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                >
                  {index + 1}
                </Text>
              </Box>
              <Box className="flex-1 pt-0.5" gap={1}>
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                >
                  {strings(instruction.titleKey)}
                </Text>
                {instruction.descriptionKey ? (
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {strings(instruction.descriptionKey)}
                  </Text>
                ) : (
                  <SettingsPathDescription />
                )}
              </Box>
            </Box>
          ))}
        </Box>

        {__DEV__ ? (
          <Box className="mx-4 mt-8" alignItems={BoxAlignItems.Start}>
            <TextButton
              onPress={() => setShowDevQrInput((isVisible) => !isVisible)}
              className="text-alternative"
            >
              {showDevQrInput
                ? 'Hide developer options (For testing only)'
                : 'Developer options (For testing only)'}
            </TextButton>
            {showDevQrInput ? (
              <Box
                backgroundColor={BoxBackgroundColor.BackgroundSection}
                className="mt-2 w-full gap-3 rounded-xl p-4"
              >
                <Box gap={1}>
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextDefault}
                    fontWeight={FontWeight.Bold}
                  >
                    Enter QR data manually
                  </Text>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    Paste the QR code payload here when testing on an emulator.
                  </Text>
                </Box>
                <TextField
                  value={manualQrPayload}
                  onChangeText={setManualQrPayload}
                  placeholder="Paste QR payload"
                  isDisabled={isBusy}
                  inputProps={{
                    autoCapitalize: 'none',
                    autoCorrect: false,
                    onSubmitEditing: triggerManualQrSubmit,
                    returnKeyType: 'done',
                  }}
                />
                <Button
                  className="w-full"
                  onPress={triggerManualQrSubmit}
                  isDisabled={!manualQrPayload.trim() || isBusy}
                  isLoading={isBusy}
                >
                  Submit QR data
                </Button>
              </Box>
            ) : null}
          </Box>
        ) : null}

        <FooterGlass
          className="mt-auto py-2"
          primaryButtonProps={{
            children: strings('app_settings.add_device.scan_qr_code_button'),
            onPress: openQRScanner,
            isDisabled: isBusy,
            isLoading: isBusy,
            testID: AddDeviceToWalletTestIds.SCAN_QR_CODE_BUTTON,
          }}
        />
      </Box>
    </SafeAreaView>
  );
};

export default AddDeviceToWallet;
