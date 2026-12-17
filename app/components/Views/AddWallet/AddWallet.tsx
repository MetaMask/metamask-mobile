import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation, StackActions } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  BottomSheet,
  BottomSheetHeader,
  Box,
  Icon,
  IconColor,
  IconName,
  IconSize,
  ListItem,
  ListItemVariant,
  Spinner,
  Text,
  TextVariant,
  TitleStandard,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import { navigateWithDetails } from '../../../util/navigation/navUtils';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { IMetaMetricsEvent } from '../../../core/Analytics/MetaMetrics.types';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import { selectQrSyncEnabled } from '../../../selectors/featureFlagController/qrSync';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { createNewSecretRecoveryPhrase } from '../../../actions/multiSrp';
import Logger from '../../../util/Logger';
import { AddWalletTestIds } from './AddWallet.testIds';

interface ActionConfig {
  analyticsEvent?: IMetaMetricsEvent;
  description: string;
  iconName: IconName;
  /** Route to navigate to when the row only performs a simple navigation. */
  routeName?: string;
  /**
   * Custom handler for rows that need to run custom or async work
   * (e.g. "Create a new wallet" or opening the import options sheet).
   */
  onPress?: () => void | Promise<void>;
  testID: string;
  title: string;
}

const AddWallet = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const isQrSyncEnabled = useSelector(selectQrSyncEnabled);
  const importOptionsSheetRef = useRef<BottomSheetRef>(null);
  const isCreatingWalletRef = useRef(false);
  const isMountedRef = useRef(true);
  const [showImportOptions, setShowImportOptions] = useState(false);
  const [isCreatingWallet, setIsCreatingWallet] = useState(false);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const openImportOptions = useCallback(() => {
    setShowImportOptions(true);
  }, []);

  const handleCreateWallet = useCallback(async () => {
    if (isCreatingWalletRef.current) {
      return;
    }
    isCreatingWalletRef.current = true;
    setIsCreatingWallet(true);
    try {
      const { words, entropySource } = await createNewSecretRecoveryPhrase();
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_COMPLETED,
        ).build(),
      );
      if (!isMountedRef.current) {
        return;
      }
      // Replace AddWallet with the backup flow (mirrors the hardware-wallet row
      // below) so the backup screens don't stack on top of this entry screen.
      // Swiping back or completing the flow then returns to the wallet instead
      // of this screen, and avoids the double transition of pushing onto it.
      navigation.dispatch(
        StackActions.replace(Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1, {
          seedPhrase: words,
          keyringId: entropySource,
          isNewWallet: true,
        }),
      );
    } catch (error) {
      Logger.error(error as Error, 'AddWallet: failed to create a new wallet');
      isCreatingWalletRef.current = false;
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_FAILED,
        )
          .addProperties({
            error_message:
              error instanceof Error ? error.message : String(error),
          })
          .build(),
      );
      if (!isMountedRef.current) {
        return;
      }
      setIsCreatingWallet(false);
      Alert.alert(
        strings('multichain_accounts.create_wallet_error_title'),
        strings('multichain_accounts.create_wallet_error_message'),
      );
    }
  }, [createEventBuilder, navigation, trackEvent]);

  const hasMultipleImportMethods = isQrSyncEnabled;

  const actionConfigs = useMemo<ActionConfig[]>(
    () => [
      hasMultipleImportMethods
        ? {
            description: strings(
              'multichain_accounts.import_wallet_description',
            ),
            iconName: IconName.Wallet,
            onPress: openImportOptions,
            testID: AddWalletTestIds.IMPORT_WALLET_BUTTON,
            title: strings('account_actions.import_wallet'),
          }
        : {
            analyticsEvent:
              MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
            description: strings(
              'multichain_accounts.add_wallet_srp_description',
            ),
            iconName: IconName.Wallet,
            routeName: Routes.MULTI_SRP.IMPORT,
            testID: AddWalletTestIds.IMPORT_WALLET_BUTTON,
            title: strings('account_actions.import_wallet'),
          },
      {
        analyticsEvent: MetaMetricsEvents.ACCOUNTS_IMPORTED_NEW_ACCOUNT,
        description: strings(
          'multichain_accounts.add_wallet_private_key_description',
        ),
        iconName: IconName.Download,
        routeName: Routes.IMPORT_PRIVATE_KEY_VIEW,
        testID: AddWalletTestIds.IMPORT_ACCOUNT_BUTTON,
        title: strings('accounts.import_account'),
      },
      {
        analyticsEvent: MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_CLICKED,
        description: strings(
          'multichain_accounts.add_wallet_create_description',
        ),
        iconName: IconName.Add,
        onPress: handleCreateWallet,
        testID: AddWalletTestIds.CREATE_WALLET_BUTTON,
        title: strings('multichain_accounts.add_wallet_create'),
      },
      {
        analyticsEvent: MetaMetricsEvents.ADD_HARDWARE_WALLET,
        description: strings(
          'multichain_accounts.add_wallet_hardware_description',
        ),
        iconName: IconName.Hardware,
        routeName: Routes.HW.CONNECT,
        testID: AddWalletTestIds.CONNECT_HARDWARE_BUTTON,
        title: strings('connect_hardware.title_select_hardware'),
      },
    ],
    [handleCreateWallet, hasMultipleImportMethods, openImportOptions],
  );

  const handleBack = useCallback(() => navigation.goBack(), [navigation]);

  const handleActionPress = useCallback(
    (config: ActionConfig) => {
      if (config.onPress) {
        if (config.analyticsEvent) {
          trackEvent(createEventBuilder(config.analyticsEvent).build());
        }
        void config.onPress();
        return;
      }
      if (!config.routeName || !config.analyticsEvent) {
        return;
      }
      if (config.routeName === Routes.HW.CONNECT) {
        // Replace AddWallet with the hardware wallet flow so completion
        // (pop(2) in the HW screens) lands on AccountSelector instead of
        // back on this screen. AddWallet and the HW flow now live in the same
        // navigator, so navigate()+goBack() would dismiss the HW flow rather
        // than this screen.
        navigation.dispatch(StackActions.replace(config.routeName));
      } else {
        navigateWithDetails(navigation, [config.routeName]);
      }
      trackEvent(createEventBuilder(config.analyticsEvent).build());
    },
    [createEventBuilder, navigation, trackEvent],
  );

  const handleImportOptionPress = useCallback(
    (routeName: string, analyticsEvent?: IMetaMetricsEvent) => {
      importOptionsSheetRef.current?.onCloseBottomSheet(() => {
        navigateWithDetails(navigation, [routeName]);
        if (analyticsEvent) {
          trackEvent(createEventBuilder(analyticsEvent).build());
        }
      });
    },
    [createEventBuilder, navigation, trackEvent],
  );

  if (isCreatingWallet) {
    return (
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={tw.style('flex-1 items-center justify-center bg-default')}
      >
        <Spinner />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isFloating={false}
        isNativeHeaderEnabled
        includesTopInset
        onBack={handleBack}
        backButtonProps={{
          accessibilityLabel: strings('navigation.back'),
          testID: AddWalletTestIds.BACK_BUTTON,
        }}
      />
      <Box testID={AddWalletTestIds.SCREEN} className="flex-1 pt-3">
        <TitleStandard
          className="mb-2 px-4"
          title={strings('multichain_accounts.add_wallet')}
        />

        {actionConfigs.map((config) => (
          <ListItem
            key={config.testID}
            isInteractive
            variant={ListItemVariant.TwoLines}
            onPress={() => handleActionPress(config)}
            testID={config.testID}
            avatar={
              <AvatarIcon
                iconName={config.iconName}
                severity={AvatarIconSeverity.Neutral}
                size={AvatarIconSize.Lg}
              />
            }
            title={config.title}
            description={config.description}
            endAccessory={
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
                accessible={false}
                importantForAccessibility="no"
                testID={AddWalletTestIds.ROW_ARROW}
              />
            }
          />
        ))}
      </Box>
      {hasMultipleImportMethods && showImportOptions ? (
        <BottomSheet
          ref={importOptionsSheetRef}
          goBack={() => setShowImportOptions(false)}
          testID={AddWalletTestIds.IMPORT_OPTIONS_SHEET}
        >
          <BottomSheetHeader>
            <Text variant={TextVariant.HeadingSm} accessibilityRole="header">
              {strings('onboarding.import_wallet_options_title')}
            </Text>
          </BottomSheetHeader>
          <ListItem
            isInteractive
            variant={ListItemVariant.OneLine}
            onPress={() =>
              handleImportOptionPress(Routes.ONBOARDING.ADD_DEVICE_TO_WALLET)
            }
            testID={AddWalletTestIds.IMPORT_FROM_EXTENSION_BUTTON}
            avatar={
              <AvatarIcon
                iconName={IconName.Monitor}
                severity={AvatarIconSeverity.Neutral}
                size={AvatarIconSize.Lg}
              />
            }
            title={strings('onboarding.metamask_extension')}
            endAccessory={
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
                accessible={false}
                importantForAccessibility="no"
              />
            }
          />
          <ListItem
            isInteractive
            variant={ListItemVariant.OneLine}
            onPress={() =>
              handleImportOptionPress(
                Routes.MULTI_SRP.IMPORT,
                MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
              )
            }
            testID={AddWalletTestIds.IMPORT_FROM_SRP_BUTTON}
            avatar={
              <AvatarIcon
                iconName={IconName.Key}
                severity={AvatarIconSeverity.Neutral}
                size={AvatarIconSize.Lg}
              />
            }
            title={strings('onboarding.using_secret_recovery_phrase')}
            endAccessory={
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
                accessible={false}
                importantForAccessibility="no"
              />
            }
          />
        </BottomSheet>
      ) : null}
    </SafeAreaView>
  );
};

export default AddWallet;
