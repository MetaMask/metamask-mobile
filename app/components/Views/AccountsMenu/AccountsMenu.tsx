import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, Alert, View, Image } from 'react-native';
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
  SectionDivider,
  ButtonAnimated,
  FontWeight,
  Tag,
  TagSeverity,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { EVENT_NAME } from '../../../core/Analytics/MetaMetrics.events';
import { ActivityScreenEntryPoint } from '../../../core/Analytics/events/activity';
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
import CapsuleGlass from '../../../component-library/components-temp/CapsuleGlass';
import BoxGlass from '../../../component-library/components-temp/BoxGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import metamaskOrangePiggy from '../../../images/metamask-orange-piggy.png';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useMyProfile } from '../SocialLeaderboard/MyProfileView/hooks/useMyProfile';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ProfileAvatar from '../SocialLeaderboard/MyProfileView/components/ProfileAvatar';
import { useAccountName } from '../../hooks/useAccountName';
import { useAccountGroupName } from '../../hooks/multichainAccounts/useAccountGroupName';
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
import SlidersHorizontalIcon from './SlidersHorizontalIcon';
import AccountPopoverGlass, { type PopoverAnchor } from './AccountPopoverGlass';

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
  const {
    showOrangeEntry,
    isMember: isOrangeMemberFromHook,
    label: orangeLabel,
    onPressMembership,
  } = useMetamaskOrangeEntry();

  // TMCU-1969 prototype: shared toggles for the Figma profile & Orange states.
  const [hasProfile, setHasProfile] = usePrototypeProfileToggle();
  const [isPrototypeOrangeMember, setPrototypeOrangeMember] =
    usePrototypeOrangeMemberToggle();
  const isOrangeMember = isOrangeMemberFromHook || isPrototypeOrangeMember;
  const onPressOrangeBanner = useCallback(() => {
    setPrototypeOrangeMember(true);
  }, [setPrototypeOrangeMember]);

  // Live social profile; overlays the mock once onboarding completes.
  const { profile: socialProfile } = useMyProfile({ enabled: hasProfile });

  // Current account identity for the no-profile avatar + name.
  const accountName = useAccountName();
  const accountGroupName = useAccountGroupName();
  const currentAccountName = accountGroupName ?? accountName;

  const accountPillRef = useRef<View>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<PopoverAnchor | null>(
    null,
  );
  const openAccountPopover = useCallback(() => {
    accountPillRef.current?.measureInWindow((x, y, _width, height) => {
      setPopoverAnchor({ x, y, height });
    });
  }, []);
  const closeAccountPopover = useCallback(() => setPopoverAnchor(null), []);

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
    if (isDrawer) {
      // TMCU-1969 prototype: the drawer sits outside SettingsFlow, so enter it
      // directly at Settings.
      navigation.navigate(Routes.SETTINGS_VIEW, {
        screen: Routes.SETTINGS.ROOT,
        params: { variant: 'wallet' },
      } as never);
      return;
    }
    navigation.navigate(Routes.SETTINGS.ROOT);
  }, [isDrawer, navigation, trackEvent, createEventBuilder]);

  const onPressAppSettings = useCallback(() => {
    trackEvent(createEventBuilder(EVENT_NAME.SETTINGS_VIEWED).build());
    navigation.navigate(Routes.SETTINGS_VIEW, {
      screen: Routes.SETTINGS.ROOT,
      params: { variant: 'app' },
    } as never);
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
            'items-start gap-4 px-4',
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
          <View ref={accountPillRef} style={tw.style('self-start')}>
            {isGlassHeader ? (
              <CapsuleGlass className="self-start">
                <ButtonAnimated
                  onPress={openAccountPopover}
                  testID="accounts-menu-account-selector"
                  accessibilityRole="button"
                  accessibilityLabel={currentAccountName}
                >
                  <Box
                    style={tw.style('px-4')}
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={1}
                  >
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={TextColor.TextDefault}
                    >
                      {currentAccountName}
                    </Text>
                    <Icon
                      name={IconName.ArrowDown}
                      size={IconSize.Sm}
                      color={IconColor.IconDefault}
                    />
                  </Box>
                </ButtonAnimated>
              </CapsuleGlass>
            ) : (
              <ButtonAnimated
                onPress={openAccountPopover}
                testID="accounts-menu-account-selector"
                accessibilityRole="button"
                accessibilityLabel={currentAccountName}
              >
                <Box
                  style={tw.style(
                    'flex-row items-center gap-1 self-start rounded-full border border-border-muted px-4 py-2',
                  )}
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextDefault}
                  >
                    {currentAccountName}
                  </Text>
                  <Icon
                    name={IconName.ArrowDown}
                    size={IconSize.Sm}
                    color={IconColor.IconDefault}
                  />
                </Box>
              </ButtonAnimated>
            )}
          </View>
          <AccountPopoverGlass
            anchor={popoverAnchor}
            onClose={closeAccountPopover}
          />
        </Box>

        {/* Full-width divider below the account selector: 20px padding above and below */}
        <Box style={tw.style('py-5')}>
          <SectionDivider marginVertical={0} />
        </Box>

        {/* MetaMask Orange membership promo card — hidden for existing members */}
        {showOrangeEntry && !isOrangeMember ? (
          <Box style={tw.style('mt-3 px-4 pb-2')}>
            <ButtonAnimated
              onPress={onPressOrangeBanner}
              testID={AccountsMenuSelectorsIDs.METAMASK_ORANGE}
              accessibilityRole="button"
              accessibilityLabel={orangeLabel}
            >
              <BoxGlass
                isGlass={isGlassHeader}
                radiusClassName="rounded-xl"
                hasSheen
                isInteractive
                style={tw.style('flex-row items-center justify-between p-4')}
              >
                <Box style={tw.style('flex-1 pr-3')}>
                  <Text
                    variant={TextVariant.HeadingSm}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextDefault}
                  >
                    {orangeLabel}
                  </Text>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                    style={tw.style('mt-1')}
                  >
                    {
                      'One membership for a higher rate, mUSD back, and member pricing.'
                    }
                  </Text>
                </Box>
                <Image
                  source={metamaskOrangePiggy}
                  style={tw.style('size-16')}
                  resizeMode="contain"
                />
              </BoxGlass>
            </ButtonAnimated>
          </Box>
        ) : null}

        {/* Primary Rows */}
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
          />
        )}

        <ActionListItem
          startAccessory={<Icon name={IconName.Activity} size={IconSize.Lg} />}
          label={strings('activity_view.title')}
          labelTextProps={{ variant: TextVariant.BodyLg }}
          onPress={onPressActivity}
          testID={AccountsMenuSelectorsIDs.ACTIVITY_BUTTON}
        />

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

        {/* Membership row for subscribed members, with Active tag */}
        {isOrangeMember && (
          <ActionListItem
            startAccessory={
              <Icon name={IconName.MetamaskFoxOutline} size={IconSize.Lg} />
            }
            label={'MetaMask Orange'}
            labelTextProps={{ variant: TextVariant.BodyLg }}
            endAccessory={
              <Box
                style={tw.style('flex-row items-center gap-2')}
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
              >
                <Tag severity={TagSeverity.Neutral}>
                  {strings('accounts_menu.membership_active')}
                </Tag>
              </Box>
            }
            onPress={onPressMembership}
            testID={AccountsMenuSelectorsIDs.MEMBERSHIP}
          />
        )}

        {isDrawer ? (
          <ActionListItem
            startAccessory={<SlidersHorizontalIcon />}
            label="Wallet settings"
            labelTextProps={{ variant: TextVariant.BodyLg }}
            onPress={onPressSettings}
            testID="accounts-menu-wallet-settings"
          />
        ) : null}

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
            label={
              isDrawer ? 'App settings' : strings('accounts_menu.settings')
            }
            labelTextProps={{ color: TextColor.TextAlternative }}
            onPress={isDrawer ? onPressAppSettings : onPressSettings}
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
    </SafeAreaView>
  );
};

export default AccountsMenu;
