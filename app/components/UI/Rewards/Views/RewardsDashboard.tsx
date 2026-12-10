import React, { useEffect, useCallback, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useFloatingTabBarInset } from '../../../../component-library/components/Navigation/TabBarFloating';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  Box,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  IconColor,
  IconName,
  SectionHeader,
  TabEmptyState,
  Text,
  TextColor,
  TextVariant,
  useHeaderStandardAnimated,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { useHeaderGlassInset } from '../../../../component-library/components-temp/HeaderGlass';
import HeaderStandardAnimatedGlass from '../../../../component-library/components-temp/HeaderStandardAnimatedGlass';
import ButtonIconGlass from '../../../../component-library/components-temp/ButtonIconGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import HeaderRootGlass from '../../../../component-library/components-temp/HeaderRootGlass';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import { REWARDS_VIEW_SELECTORS } from './RewardsView.constants';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectHasAcceptedVipInvite,
  selectHasAcceptedVipRefereeInvite,
  selectIsVipReferee,
} from '../../../../reducers/rewards/selectors';
import {
  selectIsCurrentSubscriptionVipEnabled,
  selectRewardsSubscriptionId,
} from '../../../../selectors/rewards';
import { selectVipProgramEnabled } from '../../../../selectors/featureFlagController/vipProgram';
import { useRewardsDashboardEffects } from '../hooks/useRewardsDashboardEffects';
import { useVipTitleUnlock } from '../hooks/useVipTitleUnlock';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { selectSessionProfileId } from '../../../../selectors/identity';
import type { RootState } from '../../../../reducers';
import {
  selectReferralMeEntry,
  selectSettingsReferralAvailable,
} from '../../../../reducers/rewardsMoney/selectors';
import {
  RewardsDashboardKind,
  trackRewardsDashboardViewed,
} from '../utils/rewardsDashboardViewedTracking';
import { navigateToRewardsRoute } from '../utils';
import { useOpenSocialPostComposer } from '../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer';
import { selectIsSocialV1Enabled } from '../../../../selectors/featureFlagController/socialV1';
import CampaignsPreview from '../components/Campaigns/CampaignsPreview';
import EarnRewardsPreview from '../components/EarnRewards/EarnRewardsPreview';
import BenefitsPreview from '../components/Benefits/BenefitsPreview.tsx';
import RewardsOptInSection from '../components/Money/RewardsOptInSection';
import { Pressable } from 'react-native';
import Animated from 'react-native-reanimated';
import VipIcon from '../../../../images/rewards/vip.svg';

function selectRewardsDashboardReferralMe(state: RootState) {
  const profileId = selectSessionProfileId(state);
  return selectReferralMeEntry(state, profileId)?.data;
}

const RewardsDashboard: React.FC = () => {
  const tw = useTailwind();
  const floatingTabBarInset = useFloatingTabBarInset();
  const navigation = useNavigation<AppNavigationProp>();
  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const settingsReferralAvailable = useSelector(
    selectSettingsReferralAvailable,
  );
  const settingsDisabled = !subscriptionId && !settingsReferralAvailable;
  const isVipProgramEnabled = useSelector(selectVipProgramEnabled);
  const isVipEnabled = useSelector(selectIsCurrentSubscriptionVipEnabled);
  const hasAcceptedVipInvite = useSelector(
    selectHasAcceptedVipInvite(subscriptionId),
  );
  const isVipReferee = useSelector(selectIsVipReferee);
  const hasAcceptedVipRefereeInvite = useSelector(
    selectHasAcceptedVipRefereeInvite(subscriptionId),
  );
  const referralMe = useSelector(selectRewardsDashboardReferralMe);
  const isSocialV1Enabled = useSelector(selectIsSocialV1Enabled);
  const { createEventBuilder } = useAnalytics();
  const hasTrackedDashboardViewed = useRef(false);

  useRewardsDashboardEffects();

  const isPushedScreen = navigation.getParent()?.getState()?.type !== 'tab';
  const { scrollY, titleSectionHeightSv, setTitleSectionHeight, onScroll } =
    useHeaderStandardAnimated();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { top: topInset } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: handleHeaderLayout } =
    useHeaderGlassInset(isGlassHeader, topInset);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleTitlePress = useVipTitleUnlock({ subscriptionId, isVipEnabled });

  useEffect(() => {
    if (!hasTrackedDashboardViewed.current) {
      trackRewardsDashboardViewed(createEventBuilder, {
        dashboard: RewardsDashboardKind.REWARDS,
        hasSubscription: Boolean(subscriptionId),
        referralMe,
      });
      hasTrackedDashboardViewed.current = true;
    }
  }, [createEventBuilder, referralMe, subscriptionId]);

  const handleVipPress = useCallback(() => {
    navigateToRewardsRoute(
      navigation,
      hasAcceptedVipInvite
        ? Routes.REWARDS_VIP_VIEW
        : Routes.REWARDS_VIP_SPLASH_VIEW,
    );
  }, [hasAcceptedVipInvite, navigation]);

  const handleVipRefereePress = useCallback(() => {
    navigateToRewardsRoute(
      navigation,
      hasAcceptedVipRefereeInvite
        ? Routes.REWARDS_VIP_REFEREE_VIEW
        : Routes.REWARDS_VIP_REFEREE_SPLASH_VIEW,
    );
  }, [hasAcceptedVipRefereeInvite, navigation]);

  const { openComposer } = useOpenSocialPostComposer();
  const openComposerPress = useCallback(() => {
    openComposer();
  }, [openComposer]);

  const copyTradingText = referralMe?.localized_text;
  const showCopyTrading = Boolean(
    isSocialV1Enabled &&
      copyTradingText?.tradingCommissionsSection &&
      copyTradingText.copyTradingEmptyDescription &&
      copyTradingText.copyTradingEmptyAction,
  );

  const vipButtonStyle = isGlassHeader
    ? undefined
    : tw.style('h-8 w-8 items-center justify-center');
  const vipIcon = isGlassHeader ? (
    <CapsuleGlass className="w-10 justify-center">
      <VipIcon width={24} height={24} name="VipIcon" />
    </CapsuleGlass>
  ) : (
    <VipIcon width={24} height={24} name="VipIcon" />
  );

  const headerEndAccessory = (
    <Box className="flex-row gap-2">
      {isVipProgramEnabled && isVipReferee && (
        <Pressable
          accessibilityRole="button"
          onPress={handleVipRefereePress}
          style={vipButtonStyle}
          testID={REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON}
        >
          {vipIcon}
        </Pressable>
      )}
      {isVipProgramEnabled && isVipEnabled && (
        <Pressable
          accessibilityRole="button"
          onPress={handleVipPress}
          style={vipButtonStyle}
          testID={REWARDS_VIEW_SELECTORS.VIP_BUTTON}
        >
          {vipIcon}
        </Pressable>
      )}
      {settingsDisabled ? null : (
        <ButtonIconGlass
          isCapsule={isGlassHeader}
          iconName={IconName.Setting}
          onPress={() =>
            navigateToRewardsRoute(navigation, Routes.REWARDS_SETTINGS_VIEW)
          }
          size={ButtonIconSize.Md}
          accessibilityLabel={strings('rewards.settings.title')}
          testID={REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON}
        />
      )}
    </Box>
  );

  return (
    <ErrorBoundary navigation={navigation} view="RewardsView">
      <SafeAreaView
        // A floating header pads the status bar itself, so content scrolls under both.
        edges={isGlassHeader ? {} : { top: 'additive' }}
        style={tw.style('flex-1 bg-default')}
        testID={REWARDS_VIEW_SELECTORS.SAFE_AREA_VIEW}
      >
        {isPushedScreen ? (
          <HeaderStandardAnimatedGlass
            isGlass={isGlassHeader}
            onLayout={handleHeaderLayout}
            includesTopInset={isGlassHeader}
            title={strings('rewards.main_title')}
            titleProps={{
              onPress: handleTitlePress,
              suppressHighlighting: true,
              accessibilityRole: 'button',
            }}
            scrollY={scrollY}
            titleSectionHeight={titleSectionHeightSv}
            onBack={handleBackPress}
            backButtonProps={{ testID: REWARDS_VIEW_SELECTORS.BACK_BUTTON }}
            endAccessory={headerEndAccessory}
          />
        ) : (
          <HeaderRootGlass
            isGlass={isGlassHeader}
            onLayout={handleHeaderLayout}
            includesTopInset={isGlassHeader}
            scrollY={scrollY}
            endAccessory={headerEndAccessory}
          >
            <Pressable
              accessibilityRole="header"
              onPress={handleTitlePress}
              testID={REWARDS_VIEW_SELECTORS.TITLE}
            >
              <Text variant={TextVariant.HeadingLg}>
                {strings('rewards.main_title')}
              </Text>
            </Pressable>
          </HeaderRootGlass>
        )}
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          style={tw.style('flex-1')}
          contentContainerStyle={[
            tw.style(`pb-[${floatingTabBarInset}px]`),
            { paddingTop: headerInset },
          ]}
        >
          {/* Pushed only: the large title lives in the content and collapses
              into the header on scroll, as on Activity and the home redesign.
              As a tab it stays in HeaderRoot, unchanged. */}
          {isPushedScreen ? (
            <Box
              className="px-4 py-3"
              onLayout={(event) =>
                setTitleSectionHeight(event.nativeEvent.layout.height)
              }
            >
              <Pressable
                accessibilityRole="header"
                onPress={handleTitlePress}
                testID={REWARDS_VIEW_SELECTORS.TITLE}
              >
                <Text variant={TextVariant.HeadingLg}>
                  {strings('rewards.main_title')}
                </Text>
              </Pressable>
            </Box>
          ) : null}
          <Box className="gap-3">
            {subscriptionId ? (
              <CampaignsPreview />
            ) : (
              <RewardsOptInSection
                localizedText={{
                  invitedOptInDescription:
                    referralMe?.localized_text.invitedOptInDescription ||
                    strings('rewards.onboarding.description'),
                  invitedOptInAction:
                    referralMe?.localized_text.invitedOptInAction ||
                    strings('rewards.campaign.opt_in_cta'),
                  invitedOptInLegal:
                    referralMe?.localized_text.invitedOptInLegal,
                }}
              />
            )}
            {showCopyTrading && copyTradingText ? (
              <Box testID={REWARDS_VIEW_SELECTORS.COPY_TRADING_SECTION}>
                <SectionHeader
                  title={copyTradingText.tradingCommissionsSection}
                />
                <Box className="items-center p-4">
                  <TabEmptyState
                    icon={
                      <AvatarIcon
                        iconName={IconName.People}
                        size={AvatarIconSize.Xl}
                        severity={AvatarIconSeverity.Neutral}
                        iconProps={{ color: IconColor.IconDefault }}
                      />
                    }
                    description={copyTradingText.copyTradingEmptyDescription}
                    descriptionProps={{
                      variant: TextVariant.BodyMd,
                      color: TextColor.TextAlternative,
                    }}
                    actionButtonText={copyTradingText.copyTradingEmptyAction}
                    actionButtonProps={{
                      variant: ButtonVariant.Primary,
                      size: ButtonSize.Lg,
                      className: 'mt-3 self-stretch',
                      testID: REWARDS_VIEW_SELECTORS.COPY_TRADING_ACTION,
                    }}
                    onAction={openComposerPress}
                    testID={REWARDS_VIEW_SELECTORS.COPY_TRADING_EMPTY}
                  />
                </Box>
              </Box>
            ) : (
              <EarnRewardsPreview />
            )}
            {subscriptionId ? <BenefitsPreview /> : null}
          </Box>
        </Animated.ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
};

export default RewardsDashboard;
