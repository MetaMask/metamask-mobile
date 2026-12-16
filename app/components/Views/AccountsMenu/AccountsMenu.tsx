import React, { useCallback, useMemo } from 'react';
import { ScrollView, Alert, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { useSupportConsent } from '../../hooks/useSupportConsent';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import {
  Icon,
  IconName,
  IconSize,
  IconColor,
  TextColor,
  TextVariant,
  Text,
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  ActionListItem,
  ButtonAnimated,
  FontWeight,
  Tag,
  TagSeverity,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { EVENT_NAME } from '../../../core/Analytics/MetaMetrics.events';
import { Authentication } from '../../../core/';
import { useTheme } from '../../../util/theme';
import Routes from '../../../constants/navigation/Routes';
import { strings } from '../../../../locales/i18n';
import { AccountsMenuSelectorsIDs } from './AccountsMenu.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletViewSelectorsIDs } from '../Wallet/WalletView.testIds';
import { isNotificationsFeatureEnabled } from '../../../util/notifications';
import {
  getMetamaskNotificationsReadCount,
  getMetamaskNotificationsUnreadCount,
  selectIsMetamaskNotificationsEnabled,
} from '../../../selectors/notifications';
import { METAMASK_SUPPORT_URL } from '../../../constants/urls';
import { getBetaSupportUrl } from './AccountsMenu.utils';
import { useCardUkMigrationUpdateBadge } from '../../UI/Card/hooks/useCardUkMigrationUpdateBadge';
import { useCardUkMigrationState } from '../../UI/Card/hooks/useCardUkMigrationState';
import CardUkMigrationUpdateBadge from './components/CardUkMigrationUpdateBadge/CardUkMigrationUpdateBadge';
import { selectCardActiveProviderId } from '../../../selectors/cardController';
import { useMetamaskOrangeEntry } from '../../../hooks/useMetamaskOrangeEntry';
import {
  CardFlow,
  mapUkMigrationPhaseToAnalytics,
  withCardProvider,
} from '../../UI/Card/util/metrics';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import { ActivityScreenEntryPoint } from '../../../core/Analytics/events/activity';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useMyProfile } from '../SocialLeaderboard/MyProfileView/hooks/useMyProfile';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ProfileAvatar from '../SocialLeaderboard/MyProfileView/components/ProfileAvatar';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createAccountSelectorNavDetails } from '../AccountSelector';
import { navigateWithDetails } from '../../../util/navigation/navUtils';

import {
  MOCK_PROFILE,
  usePrototypeOrangeMemberToggle,
  usePrototypeProfileToggle,
  getReopenAccountSelector,
  setReopenAccountSelector,
} from '../../../hooks/prototypeProfileState';
import { closeAccountsDrawer } from '../../../hooks/prototypeAccountsDrawer';

interface AccountsMenuProps {
  /** TMCU-1969 prototype: rendered as the X-style drawer behind Home. */
  isDrawer?: boolean;
}

const AccountsMenu = ({ isDrawer = false }: AccountsMenuProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const { colors } = useTheme();
  const { bottom: safeAreaBottom, top: safeAreaTop } = useSafeAreaInsets();
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { openSupportWithConsent } = useSupportConsent();
  const isNotificationEnabled = useSelector(
    selectIsMetamaskNotificationsEnabled,
  );
  const unreadNotificationCount = useSelector(
    getMetamaskNotificationsUnreadCount,
  );
  const readNotificationCount = useSelector(getMetamaskNotificationsReadCount);
  const cardUpdateBadgeSeverity = useCardUkMigrationUpdateBadge();
  const activeProviderId = useSelector(selectCardActiveProviderId);
  const {
    state: { phase: ukMigrationPhase },
  } = useCardUkMigrationState();
  const { isMember: isOrangeMemberFromHook, onPressMembership } =
    useMetamaskOrangeEntry();

  // TMCU-1969 prototype: shared toggles for the Figma profile & Orange states.
  const [hasProfile, setHasProfile] = usePrototypeProfileToggle();
  const [isPrototypeOrangeMember] = usePrototypeOrangeMemberToggle();
  const isOrangeMember = isOrangeMemberFromHook || isPrototypeOrangeMember;

  // Live social profile; overlays the mock once onboarding completes.
  const { profile: socialProfile } = useMyProfile({ enabled: hasProfile });

  const openAccountSelector = useCallback(() => {
    navigateWithDetails(
      { navigate: navigation.navigate },
      createAccountSelectorNavDetails({}),
    );
  }, [navigation]);

  // TMCU-1969 prototype: reopen the account selector when returning from
  // Manage Accounts (the gear icon in the sheet sets the flag).
  useFocusEffect(
    useCallback(() => {
      if (getReopenAccountSelector()) {
        setReopenAccountSelector(false);
        openAccountSelector();
      }
    }, [openAccountSelector]),
  );

  // TMCU-1969 prototype: flips the shared toggle to show the profile state,
  // as if onboarding completed inline.
  const openCreateProfile = useCallback(() => {
    setHasProfile(true);
  }, [setHasProfile]);

  const openMyProfile = useCallback(() => {
    // Push the profile on top of the menu so back returns here.
    navigation.navigate(Routes.SOCIAL.MY_PROFILE);
  }, [navigation]);

  const onPressActivity = useCallback(() => {
    trackEvent(createEventBuilder(EVENT_NAME.ACTIVITY_CLICKED).build());
    navigation.navigate(Routes.TRANSACTIONS_VIEW, {
      screen: Routes.TRANSACTIONS_VIEW,
      params: { entryPoint: ActivityScreenEntryPoint.AccountsMenu },
    });
  }, [navigation, trackEvent, createEventBuilder]);

  const onPressNotifications = useCallback(() => {
    navigation.navigate(Routes.NOTIFICATIONS.VIEW);
    if (isNotificationEnabled && isNotificationsFeatureEnabled()) {
      trackEvent(
        createEventBuilder(EVENT_NAME.NOTIFICATIONS_MENU_OPENED)
          .addProperties({
            unread_count: unreadNotificationCount,
            read_count: readNotificationCount,
          })
          .build(),
      );
    }
  }, [
    isNotificationEnabled,
    navigation,
    trackEvent,
    createEventBuilder,
    unreadNotificationCount,
    readNotificationCount,
  ]);

  const handleBack = useCallback(() => {
    if (isDrawer) {
      closeAccountsDrawer();
      return;
    }
    navigation.goBack();
  }, [isDrawer, navigation]);

  const onPressSettings = useCallback(() => {
    trackEvent(createEventBuilder(EVENT_NAME.SETTINGS_VIEWED).build());
    navigation.navigate(Routes.SETTINGS.ROOT);
  }, [navigation, trackEvent, createEventBuilder]);

  const onPressManageWallet = useCallback(() => {
    const updateLabelVisible = Boolean(cardUpdateBadgeSeverity);
    const migrationPhase = updateLabelVisible
      ? mapUkMigrationPhaseToAnalytics(ukMigrationPhase)
      : undefined;
    trackEvent(
      createEventBuilder(EVENT_NAME.CARD_HOME_CLICKED)
        .addProperties(
          withCardProvider(activeProviderId, {
            update_label_visible: updateLabelVisible,
            ...(updateLabelVisible
              ? {
                  flow: CardFlow.MIGRATION,
                  ...(migrationPhase
                    ? { migration_phase: migrationPhase }
                    : {}),
                }
              : {}),
          }),
        )
        .build(),
    );
    navigation.navigate(Routes.CARD.ROOT);
  }, [
    activeProviderId,
    cardUpdateBadgeSeverity,
    createEventBuilder,
    navigation,
    trackEvent,
    ukMigrationPhase,
  ]);

  const onPressRewards = useCallback(() => {
    navigation.navigate(Routes.REWARDS_VIEW);
  }, [navigation]);

  const goToBrowserUrl = useCallback(
    (url: string, title: string) => {
      navigation.navigate('Webview', {
        screen: 'SimpleWebview',
        params: {
          url,
          title,
        },
      });
    },
    [navigation],
  );

  const onPressSupport = useCallback(() => {
    const betaSupportUrl = getBetaSupportUrl();

    if (betaSupportUrl) {
      trackEvent(
        createEventBuilder(EVENT_NAME.NAVIGATION_TAPS_GET_HELP).build(),
      );
      goToBrowserUrl(betaSupportUrl, strings('app_settings.contact_support'));
      return;
    }

    // Defer tracking to when support actually opens (consent confirm/reject),
    // not the mere press that only shows the consent sheet.
    openSupportWithConsent(
      (url) => goToBrowserUrl(url, strings('app_settings.contact_support')),
      METAMASK_SUPPORT_URL,
      () =>
        trackEvent(
          createEventBuilder(EVENT_NAME.NAVIGATION_TAPS_GET_HELP).build(),
        ),
    );
  }, [goToBrowserUrl, trackEvent, createEventBuilder, openSupportWithConsent]);

  const onPressLock = useCallback(async () => {
    await Authentication.lockApp({ reset: false, locked: false });
  }, []);

  const onPressLogOut = useCallback(() => {
    Alert.alert(
      strings('drawer.lock_title'),
      '',
      [
        {
          text: strings('drawer.lock_cancel'),
          onPress: () => null,
          style: 'cancel',
        },
        {
          text: strings('drawer.lock_ok'),
          onPress: async () => {
            trackEvent(
              createEventBuilder(EVENT_NAME.NAVIGATION_TAPS_LOGOUT).build(),
            );
            await onPressLock();
          },
        },
      ],
      { cancelable: false },
    );
  }, [onPressLock, trackEvent, createEventBuilder]);

  const isNotificationsEnabled = useMemo(
    () => isNotificationsFeatureEnabled() && isNotificationEnabled,
    [isNotificationEnabled],
  );

  const notificationBadgeCount = useMemo(() => {
    if (unreadNotificationCount > 99) return '99+';
    return unreadNotificationCount.toString();
  }, [unreadNotificationCount]);

  const renderNotificationsEndAccessory = useMemo(() => {
    if (isNotificationsEnabled && unreadNotificationCount > 0) {
      return (
        <Box style={tw.style('flex-row items-center gap-2')}>
          <Box
            style={tw.style(
              'rounded-full px-2 py-1 min-w-6 items-center justify-center',
              {
                backgroundColor: colors.error.default,
              },
            )}
          >
            <Text
              style={tw.style('font-medium')}
              variant={TextVariant.BodyXs}
              color={TextColor.PrimaryInverse}
            >
              {notificationBadgeCount}
            </Text>
          </Box>
        </Box>
      );
    }
    return undefined;
  }, [
    isNotificationsEnabled,
    unreadNotificationCount,
    notificationBadgeCount,
    colors.error.default,
    tw,
  ]);

  const cardUpdateBadge = cardUpdateBadgeSeverity ? (
    <CardUkMigrationUpdateBadge
      severity={cardUpdateBadgeSeverity}
      testID={AccountsMenuSelectorsIDs.MANAGE_CARD_UPDATE_BADGE}
    />
  ) : null;

  const cardRowEndAccessory = cardUpdateBadge ? (
    <Box className="flex-row items-center gap-2">{cardUpdateBadge}</Box>
  ) : undefined;

  return (
    <SafeAreaView
      edges={{ bottom: 'off' }}
      style={tw.style('flex-1', { backgroundColor: colors.background.default })}
    >
      <View style={tw.style('flex-1')}>
        {isDrawer ? null : (
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            startButtonIconProps={{
              iconName: IconName.Close,
              onPress: handleBack,
              testID: AccountsMenuSelectorsIDs.BACK_BUTTON,
            }}
            includesTopInset
          />
        )}
        <ScrollView
          style={tw.style('flex-1', {
            backgroundColor: colors.background.default,
          })}
          contentContainerStyle={tw.style('flex-grow')}
          testID={AccountsMenuSelectorsIDs.ACCOUNTS_MENU_SCROLL_ID}
        >
          {/* TMCU-1969 prototype: X-style left-aligned identity block. */}
          <Box
            style={tw.style(
              'items-start gap-4 px-4 pb-3',
              isDrawer ? { paddingTop: safeAreaTop + 8 } : 'pt-2',
            )}
          >
            <ButtonAnimated
              onPress={hasProfile ? openMyProfile : openCreateProfile}
              testID="accounts-menu-profile-toggle"
              accessibilityRole="button"
              accessibilityLabel={`${socialProfile?.displayName ?? MOCK_PROFILE.name} profile`}
            >
              <Box style={tw.style('items-start gap-3')}>
                <ProfileAvatar
                  imageUrl={socialProfile?.imageUrl}
                  diameter={48}
                  testID={WalletViewSelectorsIDs.ACCOUNT_PICKER_AVATAR}
                  accessibilityLabel={`${socialProfile?.displayName ?? MOCK_PROFILE.name} profile`}
                />
                <Box style={tw.style('items-start gap-1')}>
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={1}
                  >
                    <Text
                      variant={TextVariant.HeadingMd}
                      fontWeight={FontWeight.Bold}
                      color={TextColor.TextDefault}
                    >
                      {hasProfile
                        ? (socialProfile?.displayName ?? MOCK_PROFILE.name)
                        : 'Create username'}
                    </Text>
                    {hasProfile ? (
                      <Icon
                        name={IconName.VerifiedFilled}
                        size={IconSize.Md}
                        color={IconColor.InfoDefault}
                      />
                    ) : null}
                  </Box>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {hasProfile
                      ? `@${(socialProfile?.handle ?? MOCK_PROFILE.handle).replace(/^@/, '')}`
                      : 'Get social'}
                  </Text>
                </Box>
              </Box>
            </ButtonAnimated>
          </Box>

          {/* Primary Rows */}
          <ActionListItem
            startAccessory={
              <Icon name={IconName.Activity} size={IconSize.Lg} />
            }
            label={strings('activity_view.title')}
            labelTextProps={{ variant: TextVariant.BodyLg }}
            onPress={onPressActivity}
            testID={AccountsMenuSelectorsIDs.ACTIVITY_BUTTON}
          />

          {isNotificationsFeatureEnabled() && (
            <ActionListItem
              startAccessory={
                <Icon name={IconName.Notification} size={IconSize.Lg} />
              }
              label={strings('accounts_menu.notifications')}
              labelTextProps={{ variant: TextVariant.BodyLg }}
              endAccessory={renderNotificationsEndAccessory}
              onPress={onPressNotifications}
              testID={AccountsMenuSelectorsIDs.NOTIFICATIONS_BUTTON}
              className="py-3"
            />
          )}

          <ActionListItem
            startAccessory={<Icon name={IconName.Gift} size={IconSize.Lg} />}
            label={'Rewards'}
            labelTextProps={{ variant: TextVariant.BodyLg }}
            onPress={onPressRewards}
            testID="accounts-menu-rewards-button"
          />

          <ActionListItem
            startAccessory={<Icon name={IconName.Card} size={IconSize.Lg} />}
            label={strings('accounts_menu.card_title')}
            labelTextProps={{ variant: TextVariant.BodyLg }}
            onPress={onPressManageWallet}
            endAccessory={cardRowEndAccessory}
            testID={AccountsMenuSelectorsIDs.MANAGE_CARD}
          />

          <ActionListItem
            startAccessory={
              <Icon name={IconName.MetamaskFoxOutline} size={IconSize.Lg} />
            }
            label={'MetaMask Orange'}
            labelTextProps={{ variant: TextVariant.BodyLg }}
            endAccessory={
              isOrangeMember ? (
                <Box
                  style={tw.style('flex-row items-center gap-2')}
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                >
                  <Tag severity={TagSeverity.Neutral}>
                    {strings('accounts_menu.membership_active')}
                  </Tag>
                </Box>
              ) : undefined
            }
            onPress={onPressMembership}
            testID={AccountsMenuSelectorsIDs.MEMBERSHIP}
          />

          {/* Bottom Group: anchored to bottom on tall screens */}
          <View style={tw.style('flex-1')} />
          <Box style={tw.style({ paddingBottom: safeAreaBottom + 8 })}>
            <ActionListItem
              startAccessory={
                <Box
                  alignItems={BoxAlignItems.Center}
                  justifyContent={BoxJustifyContent.Center}
                  style={tw.style('h-6 w-6')}
                >
                  <Icon
                    name={IconName.Setting}
                    size={IconSize.Md}
                    color={IconColor.IconAlternative}
                  />
                </Box>
              }
              label={strings('accounts_menu.settings')}
              labelTextProps={{ color: TextColor.TextAlternative }}
              onPress={onPressSettings}
              testID={AccountsMenuSelectorsIDs.SETTINGS}
            />

            <ActionListItem
              startAccessory={
                <Box
                  alignItems={BoxAlignItems.Center}
                  justifyContent={BoxJustifyContent.Center}
                  style={tw.style('h-6 w-6')}
                >
                  <Icon
                    name={IconName.MessageQuestion}
                    size={IconSize.Md}
                    color={IconColor.IconAlternative}
                  />
                </Box>
              }
              label={'Support'}
              labelTextProps={{ color: TextColor.TextAlternative }}
              onPress={onPressSupport}
              testID={AccountsMenuSelectorsIDs.SUPPORT}
            />

            <ActionListItem
              startAccessory={
                <Box
                  alignItems={BoxAlignItems.Center}
                  justifyContent={BoxJustifyContent.Center}
                  style={tw.style('h-6 w-6')}
                >
                  <Icon
                    name={IconName.Lock}
                    size={IconSize.Md}
                    color={IconColor.IconAlternative}
                  />
                </Box>
              }
              label={strings('accounts_menu.log_out')}
              labelTextProps={{ color: TextColor.TextAlternative }}
              onPress={onPressLogOut}
              testID={AccountsMenuSelectorsIDs.LOCK}
            />
          </Box>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
};

export default AccountsMenu;
