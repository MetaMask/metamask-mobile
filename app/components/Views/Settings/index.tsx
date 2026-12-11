import React, { useCallback } from 'react';

import { StyleSheet, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { SafeAreaView } from 'react-native-safe-area-context';
import SettingsDrawer from '../../UI/SettingsDrawer';
import { strings } from '../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { useSelector } from 'react-redux';
import { useTheme } from '../../../util/theme';
import Routes from '../../../constants/navigation/Routes';
import { Colors } from '../../../util/theme/models';
import { SettingsViewSelectorsIDs } from './SettingsView.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createSnapsSettingsListNavDetails } from '../Snaps/SnapsSettingsList/SnapsSettingsList';
import { navigateWithDetails } from '../../../util/navigation/navUtils';
import { CAN_INSTALL_THIRD_PARTY_SNAPS } from '../../../constants/snaps';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import { ManageAccountsViewedSource } from '../../../core/Analytics/events/accounts';
import { isNotificationsFeatureEnabled } from '../../../util/notifications';
import { isTestEnvironment } from '../../../util/test/utils';
import { selectSeedlessOnboardingLoginFlow } from '../../../selectors/seedlessOnboardingController';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Icon,
  IconName,
  IconSize,
  IconColor,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
const createStyles = (colors: Colors) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: colors.background.default,
      flex: 1,
      zIndex: 99999999999999,
    },
  });

function renderIcon(name: IconName) {
  return (
    <Icon name={name} size={IconSize.Lg} color={IconColor.IconAlternative} />
  );
}

const Settings = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const { colors } = useTheme();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const styles = createStyles(colors);
  const navigation = useNavigation<AppNavigationProp>();
  // TMCU-1969 prototype: the drawer opens Settings split into wallet and app
  // variants; without a variant every group shows.
  const variant = (
    useRoute().params as { variant?: 'wallet' | 'app' } | undefined
  )?.variant;
  const showWallet = variant !== 'app';
  const showApp = variant !== 'wallet';
  const headerTitle =
    variant === 'wallet'
      ? 'Wallet settings'
      : variant === 'app'
        ? 'App settings'
        : strings('app_settings.title');

  const seedphraseBackedUp = useSelector(
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (state: any) => state.user.seedphraseBackedUp,
  );

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const onPressGeneral = () => {
    trackEvent(createEventBuilder(MetaMetricsEvents.SETTINGS_GENERAL).build());
    navigation.navigate('GeneralSettings');
  };

  const onPressManageAccounts = () => {
    navigation.navigate(Routes.MANAGE_ACCOUNTS_VIEW, {
      source: ManageAccountsViewedSource.AccountMenu,
    });
  };

  const onPressAdvanced = () => {
    trackEvent(createEventBuilder(MetaMetricsEvents.SETTINGS_ADVANCED).build());
    navigation.navigate('AdvancedSettings');
  };

  const onPressNotifications = () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.SETTINGS_NOTIFICATIONS).build(),
    );
    navigation.navigate(Routes.SETTINGS.NOTIFICATIONS);
  };

  const onPressBackupAndSync = () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.SETTINGS_BACKUP_AND_SYNC).build(),
    );
    navigation.navigate(Routes.SETTINGS.BACKUP_AND_SYNC);
  };

  const onPressSecurity = () => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.SETTINGS_SECURITY_AND_PRIVACY,
      ).build(),
    );
    trackEvent(
      createEventBuilder(MetaMetricsEvents.VIEW_SECURITY_SETTINGS).build(),
    );
    navigation.navigate('SecuritySettings');
  };

  const onPressOnRamp = () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.ONRAMP_SETTINGS_CLICKED).build(),
    );
    navigation.navigate(Routes.RAMP.SETTINGS);
  };

  const onPressContacts = () => {
    navigation.navigate(Routes.SETTINGS.CONTACTS);
  };

  const onPressNetworks = () => {
    navigation.navigate(Routes.SETTINGS.NETWORKS_MANAGEMENT);
  };

  const onPressPermissions = () => {
    navigation.navigate(Routes.SETTINGS.SDK_SESSIONS_MANAGER);
  };

  const onPressExperimental = () => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.SETTINGS_EXPERIMENTAL).build(),
    );
    navigation.navigate('ExperimentalSettings');
  };

  const onPressAesCryptoTestForm = () => {
    navigation.navigate('AesCryptoTestForm');
  };

  const onPressDeveloperOptions = () => {
    navigation.navigate('DeveloperOptions');
  };
  const onPressFeatureFlagOverride = () => {
    navigation.navigate(Routes.FEATURE_FLAG_OVERRIDE);
  };

  const onPressAbout = () => {
    navigation.navigate(Routes.SETTINGS.COMPANY);
  };

  const onPressSnaps = () => {
    navigateWithDetails(navigation, createSnapsSettingsListNavDetails());
  };

  const oauthFlow = useSelector(selectSeedlessOnboardingLoginFlow);

  return (
    <SafeAreaView style={styles.wrapper} edges={['left', 'right']}>
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={headerTitle}
        onBack={handleBack}
        backButtonProps={{ testID: SettingsViewSelectorsIDs.BACK_BUTTON }}
        testID={SettingsViewSelectorsIDs.SETTINGS_HEADER}
        includesTopInset
      />
      <ScrollView
        style={styles.wrapper}
        contentInsetAdjustmentBehavior="automatic"
        testID={SettingsViewSelectorsIDs.SETTINGS_SCROLL_ID}
      >
        {showWallet ? (
          <>
            <Box
              style={tw.style('px-4 pb-2 pt-3')}
              testID={SettingsViewSelectorsIDs.GROUP_ACCOUNTS}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.accounts')}
              </Text>
            </Box>
            <SettingsDrawer
              onPress={onPressManageAccounts}
              title={strings('multichain_accounts.manage_accounts.title')}
              startAccessory={renderIcon(IconName.Wallet)}
              testID={SettingsViewSelectorsIDs.MANAGE_ACCOUNTS}
            />

            <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
            <Box
              style={tw.style('px-4 pb-2 pt-0')}
              testID={SettingsViewSelectorsIDs.GROUP_SECURITY_AND_PRIVACY}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.security_and_privacy')}
              </Text>
            </Box>
            <SettingsDrawer
              onPress={onPressSecurity}
              title={strings('app_settings.security_row_title')}
              startAccessory={renderIcon(IconName.Lock)}
              warning={
                !oauthFlow && !seedphraseBackedUp
                  ? strings('drawer.settings_warning')
                  : ''
              }
              testID={SettingsViewSelectorsIDs.SECURITY}
            />
            <SettingsDrawer
              onPress={onPressPermissions}
              title={strings('accounts_menu.permissions')}
              startAccessory={renderIcon(IconName.SecurityTick)}
              testID={SettingsViewSelectorsIDs.PERMISSIONS}
            />
            <SettingsDrawer
              onPress={onPressBackupAndSync}
              title={strings('backupAndSync.title')}
              startAccessory={renderIcon(IconName.SecurityTime)}
              testID={SettingsViewSelectorsIDs.BACKUP_AND_SYNC}
            />

            <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
            <Box
              style={tw.style('px-4 pb-2 pt-0')}
              testID={SettingsViewSelectorsIDs.GROUP_TRANSACTIONS_AND_ASSETS}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.transactions_and_assets')}
              </Text>
            </Box>
            <SettingsDrawer
              title={strings('app_settings.fiat_on_ramp.title')}
              onPress={onPressOnRamp}
              startAccessory={renderIcon(IconName.AttachMoney)}
              testID={SettingsViewSelectorsIDs.ON_RAMP}
            />
            <SettingsDrawer
              onPress={onPressNetworks}
              title={strings('app_settings.networks_title')}
              startAccessory={renderIcon(IconName.Hierarchy)}
              testID={SettingsViewSelectorsIDs.NETWORKS}
            />
            <SettingsDrawer
              onPress={onPressContacts}
              title={strings('app_settings.contacts_title')}
              startAccessory={renderIcon(IconName.Bookmark)}
              testID={SettingsViewSelectorsIDs.CONTACTS}
            />

            {variant === 'wallet' ? (
              <>
                <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
                <Box
                  style={tw.style('px-4 pb-2 pt-0')}
                  testID={SettingsViewSelectorsIDs.GROUP_MORE}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('app_settings.groups.more')}
                  </Text>
                </Box>
              </>
            ) : null}
            <SettingsDrawer
              onPress={onPressAdvanced}
              title={strings('app_settings.advanced_title')}
              startAccessory={renderIcon(IconName.Data)}
              testID={SettingsViewSelectorsIDs.ADVANCED}
            />
            {CAN_INSTALL_THIRD_PARTY_SNAPS && (
              <SettingsDrawer
                title={strings('app_settings.snaps.title')}
                onPress={onPressSnaps}
                startAccessory={renderIcon(IconName.Snaps)}
                testID={SettingsViewSelectorsIDs.SNAPS}
              />
            )}
          </>
        ) : null}
        {showApp ? (
          <>
            {showWallet ? (
              <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
            ) : null}
            <Box
              style={tw.style('px-4 pb-2', showWallet ? 'pt-0' : 'pt-3')}
              testID={SettingsViewSelectorsIDs.GROUP_GENERAL}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.general')}
              </Text>
            </Box>
            <SettingsDrawer
              onPress={onPressGeneral}
              title={strings('app_settings.preferences_and_display_title')}
              startAccessory={renderIcon(IconName.Customize)}
              testID={SettingsViewSelectorsIDs.GENERAL}
            />
            {isNotificationsFeatureEnabled() && (
              <SettingsDrawer
                onPress={onPressNotifications}
                title={strings('app_settings.notifications_title')}
                startAccessory={renderIcon(IconName.Notification)}
                testID={SettingsViewSelectorsIDs.NOTIFICATIONS}
              />
            )}

            <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
            <Box
              style={tw.style('px-4 pb-2 pt-0')}
              testID={SettingsViewSelectorsIDs.GROUP_MORE}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.more')}
              </Text>
            </Box>
            <SettingsDrawer
              title={strings('app_settings.experimental_title')}
              onPress={onPressExperimental}
              startAccessory={renderIcon(IconName.Flask)}
              testID={SettingsViewSelectorsIDs.EXPERIMENTAL}
            />
            <SettingsDrawer
              title={strings('app_settings.info_title')}
              onPress={onPressAbout}
              startAccessory={renderIcon(IconName.Info)}
              testID={SettingsViewSelectorsIDs.ABOUT_METAMASK}
            />

            {/* TMCU-1969 prototype: developer-only entries grouped separately. */}
            <SectionDivider marginVertical={0} className="mx-4 mb-4 mt-3" />
            <Box
              style={tw.style('px-4 pb-2 pt-0')}
              testID={SettingsViewSelectorsIDs.GROUP_DEVELOP}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings('app_settings.groups.develop')}
              </Text>
            </Box>
            {
              /**
               * This drawer is only visible in test mode.
               * It is used to test the AES crypto functions.
               *
               * If this is shown in production, it is a bug.
               */
              isTestEnvironment && (
                <SettingsDrawer
                  title={strings('app_settings.aes_crypto_test_form_title')}
                  onPress={onPressAesCryptoTestForm}
                  startAccessory={renderIcon(IconName.SecurityKey)}
                  testID={SettingsViewSelectorsIDs.AES_CRYPTO_TEST_FORM}
                />
              )
            }
            {process.env.MM_ENABLE_SETTINGS_PAGE_DEV_OPTIONS === 'true' && (
              <SettingsDrawer
                title={strings('app_settings.developer_options.title')}
                onPress={onPressDeveloperOptions}
                startAccessory={renderIcon(IconName.Code)}
              />
            )}
            {process.env.METAMASK_ENVIRONMENT !== 'production' && (
              <SettingsDrawer
                title={strings('app_settings.feature_flag_override.title')}
                onPress={onPressFeatureFlagOverride}
                startAccessory={renderIcon(IconName.Details)}
              />
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

export default Settings;
