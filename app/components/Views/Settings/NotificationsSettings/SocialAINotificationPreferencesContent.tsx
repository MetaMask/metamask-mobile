/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { Switch, TouchableOpacity, View } from 'react-native';
import { useSelector } from 'react-redux';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { getHardwareTier } from '#app/util/deviceCapability';
import { strings } from '../../../../../locales/i18n';
import type { RootStackParamList } from '../../../../core/NavigationService/types';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import {
  fireSwitchHaptic,
  ImpactFeedbackStyle,
  ImpactMoment,
  playImpact,
} from '../../../../util/haptics';
import { useTheme } from '../../../../util/theme';
import ErrorState from '../../Homepage/components/ErrorState/ErrorState';
import TraderAvatar from '../../../UI/SocialFeed/components/TraderAvatar';
import {
  PreferencesSkeleton,
  TradersFollowedSkeleton,
} from '../../SocialLeaderboard/NotificationPreferences/components/Skeletons';
import ThresholdRadioList from '../../SocialLeaderboard/NotificationPreferences/components/ThresholdRadioList';
import {
  DEFAULT_TX_AMOUNT_LIMIT,
  useFollowedTraders,
  useNotificationPreferences,
  type TxAmountThreshold,
} from '../../SocialLeaderboard/NotificationPreferences/hooks';
import { areTradingSignalsChannelsDisabled } from '../../SocialLeaderboard/NotificationPreferences/hooks/tradingSignalsChannels';
import { NotificationPreferencesSelectorsIDs } from '../../SocialLeaderboard/NotificationPreferences/NotificationPreferences.testIds';
import { navigateToSocialV1Profile } from '../../SocialLeaderboard/navigation/navigateToSocialV1Profile';

const AVATAR_SIZE = 40;

interface TraderNotificationRowProps {
  traderId: string;
  username: string;
  address: string;
  avatarUri?: string;
  isEnabled: boolean;
  isDisabled: boolean;
  withHorizontalPadding: boolean;
  onToggle: (traderId: string) => void;
  onPress: (traderId: string, username: string) => void;
}

const TraderNotificationRow: React.FC<TraderNotificationRowProps> = ({
  traderId,
  username,
  address,
  avatarUri,
  isEnabled,
  isDisabled,
  withHorizontalPadding,
  onToggle,
  onPress,
}) => {
  const tw = useTailwind();
  const { colors, brandColors } = useTheme();

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      className={`${withHorizontalPadding ? 'px-4' : ''} py-3${
        isDisabled ? ' opacity-50' : ''
      }`}
      testID={NotificationPreferencesSelectorsIDs.TRADER_ROW(traderId)}
    >
      <TouchableOpacity
        onPress={() => onPress(traderId, username)}
        accessibilityRole="button"
        style={tw.style('flex-row items-center gap-3 flex-1 min-w-0 mr-3')}
        testID={NotificationPreferencesSelectorsIDs.TRADER_PRESS(traderId)}
      >
        <TraderAvatar
          imageUrl={avatarUri}
          address={address}
          profileId={traderId}
          size={AVATAR_SIZE}
          recyclingKey={traderId}
        />

        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
          numberOfLines={1}
          className="flex-1"
        >
          {username}
        </Text>
      </TouchableOpacity>

      <Switch
        value={isEnabled}
        onValueChange={() => onToggle(traderId)}
        disabled={isDisabled}
        trackColor={{
          true: colors.primary.default,
          false: colors.border.muted,
        }}
        thumbColor={brandColors.white}
        ios_backgroundColor={colors.border.muted}
        testID={NotificationPreferencesSelectorsIDs.TRADER_TOGGLE(traderId)}
      />
    </Box>
  );
};

export interface SocialAINotificationPreferencesContentProps {
  showPushToggle?: boolean;
  withHorizontalPadding?: boolean;
  /**
   * Forces the dependent Trading Signals UI (thresholds, traders) into the
   * disabled/greyed-out look — same as when both channels are off. Used by
   * the feature notifications gate while the master toggle is still off.
   */
  disabled?: boolean;
}

const SocialAINotificationPreferencesContent = ({
  showPushToggle = true,
  withHorizontalPadding = true,
  disabled = false,
}: SocialAINotificationPreferencesContentProps) => {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const tw = useTailwind();
  const { colors, brandColors } = useTheme();
  const isEnabled = useSelector(selectSocialLeaderboardEnabled);
  const currentCurrency = useSelector(selectCurrentCurrency);
  const [hardware] = useState(() => getHardwareTier());
  const network = useNetworkTier();
  // The settings scroll view mounts the entire page of traders at once.
  const loadRemoteAvatars =
    hardware !== 'LOW' && network !== 'NONE' && network !== 'SLOW_CELLULAR';

  const {
    traders: followedTraders,
    isComplete: isFollowingComplete,
    isLoading: isLoadingFollowed,
    error: followedError,
    refresh: refreshFollowed,
  } = useFollowedTraders({ enabled: isEnabled });

  const {
    preferences,
    isLoading: isLoadingPreferences,
    setPushNotificationsEnabled,
    setTxAmountLimit,
    toggleTraderNotification,
    isTraderNotificationEnabled,
  } = useNotificationPreferences();

  const handleTraderPress = useCallback(
    (traderId: string, traderName: string) => {
      const trader = followedTraders.find((item) => item.id === traderId);
      navigateToSocialV1Profile(navigation, {
        traderId,
        traderName,
        traderAddress: trader?.address,
        traderAvatarUri: trader?.avatarUri,
      });
    },
    [followedTraders, navigation],
  );

  const showPreferencesSkeleton = isLoadingPreferences;
  const tradingSignalsChannelsDisabled =
    disabled ||
    isLoadingPreferences ||
    areTradingSignalsChannelsDisabled(preferences);

  const handleSetEnabled = useCallback(
    (value: boolean) => {
      if (isLoadingPreferences) {
        return Promise.resolve();
      }
      fireSwitchHaptic(ImpactFeedbackStyle.Medium, { override: true });
      return setPushNotificationsEnabled(value);
    },
    [isLoadingPreferences, setPushNotificationsEnabled],
  );

  const handleToggleTrader = useCallback(
    (traderId: string) => {
      if (tradingSignalsChannelsDisabled) {
        return Promise.resolve();
      }
      fireSwitchHaptic(ImpactFeedbackStyle.Light);
      return toggleTraderNotification(traderId);
    },
    [tradingSignalsChannelsDisabled, toggleTraderNotification],
  );

  const handleSetTxAmountLimit = useCallback(
    (value: TxAmountThreshold) => {
      if (
        tradingSignalsChannelsDisabled ||
        value === preferences.txAmountLimit
      ) {
        return Promise.resolve();
      }
      playImpact(ImpactMoment.QuickAmountSelection);
      return setTxAmountLimit(value);
    },
    [
      tradingSignalsChannelsDisabled,
      preferences.txAmountLimit,
      setTxAmountLimit,
    ],
  );

  const showFollowedError =
    Boolean(followedError) && followedTraders.length === 0;
  const showFollowedLoading =
    !showFollowedError && isLoadingFollowed && followedTraders.length === 0;
  const showFollowedOffline =
    network === 'NONE' && !isFollowingComplete && followedTraders.length === 0;
  const showFollowedEmpty =
    isFollowingComplete &&
    !showFollowedError &&
    !isLoadingFollowed &&
    followedTraders.length === 0;
  const horizontalPaddingClassName = withHorizontalPadding ? 'px-4' : '';
  const separatorStyle = tw.style(
    `h-px bg-muted${withHorizontalPadding ? ' mx-4' : ''}`,
  );

  return (
    <>
      {showPreferencesSkeleton ? (
        <PreferencesSkeleton />
      ) : (
        <>
          {showPushToggle ? (
            <>
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                justifyContent={BoxJustifyContent.Between}
                className={`${horizontalPaddingClassName} py-4`}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextDefault}
                >
                  {strings(
                    'social_leaderboard.notification_preferences.allow_push_notifications',
                  )}
                </Text>
                <Switch
                  value={Boolean(preferences.pushNotificationsEnabled)}
                  onValueChange={handleSetEnabled}
                  trackColor={{
                    true: colors.primary.default,
                    false: colors.border.muted,
                  }}
                  thumbColor={brandColors.white}
                  ios_backgroundColor={colors.border.muted}
                  testID={NotificationPreferencesSelectorsIDs.GLOBAL_TOGGLE}
                />
              </Box>

              <View style={separatorStyle} />
            </>
          ) : null}

          <ThresholdRadioList
            selected={
              (preferences.txAmountLimit ??
                DEFAULT_TX_AMOUNT_LIMIT) as TxAmountThreshold
            }
            onChange={handleSetTxAmountLimit}
            isDisabled={tradingSignalsChannelsDisabled}
            currency={currentCurrency}
            labelText={strings(
              'social_leaderboard.notification_preferences.trades_over_label',
            )}
            withHorizontalPadding={withHorizontalPadding}
            testIDForAmount={
              NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION
            }
          />
        </>
      )}

      <Box
        className={`${horizontalPaddingClassName} pb-2 pt-5`}
        testID={NotificationPreferencesSelectorsIDs.TRADERS_SECTION}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={
            tradingSignalsChannelsDisabled
              ? TextColor.TextMuted
              : TextColor.TextDefault
          }
        >
          {strings(
            'social_leaderboard.notification_preferences.traders_you_follow',
          )}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          color={
            tradingSignalsChannelsDisabled
              ? TextColor.TextMuted
              : TextColor.TextAlternative
          }
          className="mt-0.5"
        >
          {strings(
            'social_leaderboard.notification_preferences.traders_you_follow_desc',
          )}
        </Text>
      </Box>

      {showFollowedError ? (
        <Box testID={NotificationPreferencesSelectorsIDs.TRADERS_ERROR}>
          <ErrorState
            title={strings(
              'social_leaderboard.notification_preferences.error_loading_followed',
            )}
            onRetry={refreshFollowed}
          />
        </Box>
      ) : showFollowedLoading ? (
        <View testID={NotificationPreferencesSelectorsIDs.TRADERS_LOADING}>
          <TradersFollowedSkeleton />
        </View>
      ) : showFollowedEmpty || showFollowedOffline ? (
        <Box
          className={`${horizontalPaddingClassName} py-6`}
          testID={
            showFollowedEmpty
              ? NotificationPreferencesSelectorsIDs.TRADERS_EMPTY
              : undefined
          }
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {showFollowedOffline
              ? strings('offline_mode.title')
              : strings(
                  'social_leaderboard.notification_preferences.traders_you_follow_empty',
                )}
          </Text>
        </Box>
      ) : (
        followedTraders.map((trader) => (
          <TraderNotificationRow
            key={trader.id}
            traderId={trader.id}
            username={trader.username}
            address={trader.address}
            avatarUri={
              loadRemoteAvatars || trader.avatarUri?.startsWith('foxicon://')
                ? trader.avatarUri
                : undefined
            }
            isEnabled={isTraderNotificationEnabled(trader.id)}
            isDisabled={tradingSignalsChannelsDisabled}
            withHorizontalPadding={withHorizontalPadding}
            onToggle={handleToggleTrader}
            onPress={handleTraderPress}
          />
        ))
      )}
    </>
  );
};

export default SocialAINotificationPreferencesContent;
