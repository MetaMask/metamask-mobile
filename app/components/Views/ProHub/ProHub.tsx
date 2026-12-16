import React, { useCallback, useEffect, useMemo } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  IconName,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Routes from '../../../constants/navigation/Routes';
import { strings } from '../../../../locales/i18n';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { ProHubTestIds } from './ProHub.testIds';
import {
  ALSO_INCLUDED_ITEMS,
  CARD_SPEND_ALLOWANCE_USD,
  MOCK_PRO_HUB_STATS,
  TRADE_ALLOWANCE_ROUTES,
  type ProHubDetailRoute,
  type TradeAllowanceId,
} from './ProHub.constants';
import AlsoIncludedRow from './components/AlsoIncludedRow';
import MembershipBanner from './components/MembershipBanner';
import BenefitRow from './components/BenefitRow';
import MoneyCard, { type MoneyCardStatusTone } from './components/MoneyCard';
import MoneyUpsellMessage, {
  getMoneyUpsell,
} from './components/MoneyUpsellMessage';
import MembershipHero from './components/MembershipHero';
import MembershipStatusPill from './components/MembershipStatusPill';
import ResumeMembershipSheet from './components/ResumeMembershipSheet';
import {
  formatSignedEarnings,
  formatUsd,
  formatWholeUsd,
  getAnnualMembershipPrice,
  hasPositiveEarnings,
} from './ProHub.utils';
import { MembershipAlertAction } from './components/MembershipBanner/MembershipBanner.utils';
import { useMembershipBannerModel } from './hooks/useMembershipBannerModel';
import { useResumeMembership } from './hooks/useResumeMembership';
import { useOpenMembershipAddFunds } from './hooks/useOpenMembershipAddFunds';
import { useProHubCardEarnings } from './hooks/useProHubCardEarnings';
import { useProHubTotalEarnings } from './hooks/useProHubTotalEarnings';
import { useProHubDeviceProfile } from './hooks/useProHubDeviceProfile';
import { useProHubRefresh } from './hooks/useProHubRefresh';
import { useHasProMembership } from '../../../hooks/useHasProMembership';
import {
  MoneyAccountPlusEntry,
  resolveMoneyAccountPlusEntry,
  useMoneyAccountPlusAccessState,
} from '../../../hooks/useMoneyAccountPlusAccess';
import {
  selectIsMoneyAccountPlusAnnual,
  selectIsMoneyAccountPlusTrialing,
} from '../../../selectors/subscriptionController';
import { selectPrivacyMode } from '../../../selectors/preferencesController';
import useMoneyAccountBalance from '../../UI/Money/hooks/useMoneyAccountBalance';
import { useMoneyDepositTokens } from '../../UI/Money/hooks/useMoneyDepositTokens';
import useMoneyPremiumVaultRate from '../../UI/Money/hooks/useMoneyPremiumVaultRate';
import { parseApy } from '../../UI/Money/utils/apy';
import { useProjectedEarnings } from '../../UI/Money/hooks/useProjectedEarnings';
import UnlockMoreValue from './components/UnlockMoreValue';
import MemberPricingOnTrades from './components/MemberPricingOnTrades';
import HeaderBaseGlass from '../../../component-library/components-temp/HeaderBaseGlass';
import ButtonIconGlass from '../../../component-library/components-temp/ButtonIconGlass';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { PullToRefreshScrollView } from '../../../component-library/components-temp/PullToRefresh';

const formatPercent = (value: number): string => `${value}%`;

/** Text that the earnings formatter returns when the amount is unknown. */
const FAILED_EARNINGS_PLACEHOLDER = '—';

/** Text for the Money balance until a balance is available. */
const BALANCE_PLACEHOLDER = '—';

const ProHub = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  // A null tier is unknown, never low-end. A low-end device drops the blur
  // and the banner gradient.
  const { isLowEndDevice, isGlassHeader } = useProHubDeviceProfile();
  // No network means local UI only, so a pull to refresh sends no request.
  const isOffline = useNetworkTier() === 'NONE';
  const { model: membershipBanner, subscription } = useMembershipBannerModel();
  const { openAddFunds, isCheckingBalance } = useOpenMembershipAddFunds();
  const {
    totalFiatFormatted: moneyBalanceFormatted,
    lastKnownTotalFiatFormatted,
    tokenTotal,
    refetchBalance,
  } = useMoneyAccountBalance();
  const { refreshing, onRefresh } = useProHubRefresh(refetchBalance);
  // The hook logs its own errors, so the promise never rejects.
  const handleRefresh = useCallback(() => {
    if (isOffline) {
      return;
    }
    onRefresh().catch(() => undefined);
  }, [isOffline, onRefresh]);
  const {
    resumeMembership,
    isResuming,
    errorMessage: resumeErrorMessage,
    isResumedSheetVisible,
    dismissResumedSheet,
  } = useResumeMembership();
  const { access: proAccess, isSubscriptionsSettled } =
    useMoneyAccountPlusAccessState();
  const hasMembership = useHasProMembership();
  const isTrialing = useSelector(selectIsMoneyAccountPlusTrialing);
  const isAnnual = useSelector(selectIsMoneyAccountPlusAnnual);
  const privacyMode = useSelector(selectPrivacyMode);
  // Dev builds always show the card section so any account can test it.
  const showUnlockMoreValue = isAnnual || __DEV__;
  const { amount: totalInterest, isLoading: isEarningsLoading } =
    useProHubTotalEarnings();
  const { amount: cardEarnings } = useProHubCardEarnings();
  const { ratePercentFormatted, rate, vaultRateQuery } =
    useMoneyPremiumVaultRate();
  const positions = vaultRateQuery.data?.positions;
  const moneyBalanceApy = ratePercentFormatted ?? '—';
  // The balance is undefined while it loads and when the fetch fails. That is
  // not a zero balance, so show the last known balance, or a placeholder.
  const moneyBalanceText =
    moneyBalanceFormatted ?? lastKnownTotalFiatFormatted ?? BALANCE_PLACEHOLDER;
  const isMoneyEmpty = tokenTotal !== undefined && !tokenTotal.gt(0);
  const hasMoneyEarnings = hasPositiveEarnings(totalInterest);
  const { tokens: depositTokens } = useMoneyDepositTokens({
    overrideToUsd: true,
  });
  const { totalAssetsFiat } = useProjectedEarnings(depositTokens, undefined);
  const membershipAnnualPrice = getAnnualMembershipPrice(subscription);
  const moneyUpsell = useMemo(
    () =>
      getMoneyUpsell({
        moneyBalance: tokenTotal?.toNumber(),
        stablecoinsElsewhere: totalAssetsFiat,
        apyDecimal: parseApy(rate),
        positions,
        membershipAnnualPrice,
      }),
    [membershipAnnualPrice, positions, rate, tokenTotal, totalAssetsFiat],
  );
  const moneyAvailable =
    moneyUpsell && totalAssetsFiat > 0
      ? strings('pro_hub.member_pricing.available_currency', {
          amount: formatUsd(totalAssetsFiat),
        })
      : undefined;
  let moneyStatus: string | undefined;
  let moneyStatusTone: MoneyCardStatusTone = 'success';
  if (hasMoneyEarnings) {
    moneyStatus = strings('pro_hub.your_benefits.earned', {
      amount: formatSignedEarnings(totalInterest),
    });
  } else if (
    totalInterest !== FAILED_EARNINGS_PLACEHOLDER &&
    !isEarningsLoading
  ) {
    // Nothing earned yet, with or without funds. A loading or failed state shows no label.
    moneyStatus = strings('pro_hub.money_card.start_earning');
    moneyStatusTone = 'primary';
  }
  const hasCardEarnings = hasPositiveEarnings(cardEarnings);
  // The card allowance is $1,000 on a monthly plan and $12,000 on an annual plan.
  const cardAvailable = strings('pro_hub.member_pricing.available_currency', {
    amount: formatWholeUsd(
      isAnnual
        ? CARD_SPEND_ALLOWANCE_USD.annual
        : CARD_SPEND_ALLOWANCE_USD.monthly,
    ),
  });
  let cardTrailing: string | undefined;
  if (isTrialing) {
    cardTrailing = strings('pro_hub.musd_back_locked');
  } else if (hasCardEarnings) {
    cardTrailing = strings('pro_hub.your_benefits.earned', {
      amount: formatSignedEarnings(cardEarnings),
    });
  }
  // Same settled flag as the Orange row. Access can already be Subscriber
  // from a leftover entitlement while the subscriptions refetch is in flight.
  const entry = resolveMoneyAccountPlusEntry({
    access: proAccess,
    hasMembership,
    isSubscriptionsSettled,
  });
  // A cached membership is enough to render the hub. Access stays Unknown
  // for past-due, awaiting-funds, and unpaid plans until the subscriptions
  // query settles, and a failed refresh would otherwise leave only the header.
  const showHubContent = entry === MoneyAccountPlusEntry.Hub;

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  // Statuses the hub banner can show stay, including in a blocked country,
  // so a member can still cancel. Unknown access waits for the first fetch.
  // A canceled, incomplete, or missing plan leaves.
  useEffect(() => {
    if (
      entry === MoneyAccountPlusEntry.Hub ||
      entry === MoneyAccountPlusEntry.Pending
    ) {
      return;
    }
    navigation.goBack();
  }, [entry, navigation]);

  const handleOpenDetail = useCallback(
    (route: ProHubDetailRoute) => {
      navigation.navigate(route);
    },
    [navigation],
  );

  const handleOpenMembershipValue = useCallback(
    () => handleOpenDetail(Routes.PRO_HUB.MEMBERSHIP_VALUE),
    [handleOpenDetail],
  );

  const handleOpenMoneyEarnings = useCallback(
    () => handleOpenDetail(Routes.PRO_HUB.MONEY_EARNINGS),
    [handleOpenDetail],
  );

  const handleOpenCardEarnings = useCallback(
    () => handleOpenDetail(Routes.PRO_HUB.CARD_EARNINGS),
    [handleOpenDetail],
  );

  const handleOpenTradeAllowance = useCallback(
    (id: TradeAllowanceId) => handleOpenDetail(TRADE_ALLOWANCE_ROUTES[id]),
    [handleOpenDetail],
  );

  const handleMoneyUpsellPress = useCallback(() => {
    navigation.navigate(Routes.PRO_HUB.MONEY_MODALS, {
      screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
    });
  }, [navigation]);

  const handleManageMembership = useCallback(() => {
    navigation.navigate(Routes.PRO_HUB.MEMBERSHIP);
  }, [navigation]);

  // Card is inside Home. Naming it here keeps the accounts menu, which is
  // still the Home screen under Pro Hub, from appearing before the card.
  // Passing `{ pop: true }` returns to the existing HomeNav instead of pushing
  // a second copy on top of Pro Hub.
  const handleGetCard = useCallback(() => {
    navigation.navigate(
      Routes.ONBOARDING.HOME_NAV,
      { screen: Routes.CARD.ROOT },
      { pop: true },
    );
  }, [navigation]);

  // Live regions miss users whose focus stays on the banner action.
  useEffect(() => {
    if (!isResuming) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('pro_hub.membership.resume_in_progress'),
    );
  }, [isResuming]);

  useEffect(() => {
    if (!resumeErrorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(resumeErrorMessage);
  }, [resumeErrorMessage]);

  const handleMembershipAlertAction = useCallback(
    (action: MembershipAlertAction) => {
      switch (action) {
        case MembershipAlertAction.AddFunds:
          void openAddFunds(subscription);
          return;
        case MembershipAlertAction.Renew:
          navigation.navigate(Routes.PRO_SUBSCRIPTION.ROOT);
          return;
        case MembershipAlertAction.Resume:
          // A period-end cancel is still a membership, so the subscription
          // screen would send the user straight back. Uncancel here instead.
          void resumeMembership();
          return;
        default: {
          const unexpectedAction: never = action;
          return unexpectedAction;
        }
      }
    },
    [navigation, openAddFunds, resumeMembership, subscription],
  );

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-background-default')}
      edges={['top', 'bottom']}
      testID={ProHubTestIds.CONTAINER}
    >
      <HeaderBaseGlass
        isGlass={isGlassHeader}
        isFloating={false}
        testID={ProHubTestIds.HEADER_ROOT}
        className="px-4"
        startButtonIconProps={{
          iconName: IconName.ArrowLeft,
          onPress: handleBack,
          accessibilityLabel: strings('navigation.back'),
          testID: ProHubTestIds.BACK_BUTTON,
        }}
        endAccessory={
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-x-2"
          >
            {/* Show the status only with the hub body. Before the fetch settles,
                the banner model is Unavailable and would show a false status. */}
            {showHubContent ? (
              <MembershipStatusPill
                model={membershipBanner}
                isGlass={isGlassHeader}
              />
            ) : null}
            <ButtonIconGlass
              isCapsule={isGlassHeader}
              iconName={IconName.Setting}
              onPress={handleManageMembership}
              accessibilityLabel={strings('pro_hub.manage')}
              testID={ProHubTestIds.MANAGE_PLANS_BUTTON}
            />
          </Box>
        }
      />

      {showHubContent && (
        <PullToRefreshScrollView
          refreshing={refreshing}
          onRefresh={handleRefresh}
          scrollViewProps={{
            testID: ProHubTestIds.SCROLL_VIEW,
            contentContainerStyle: tw.style('px-4 pt-6 pb-2'),
            showsVerticalScrollIndicator: false,
          }}
        >
          <Box className="w-full gap-y-4">
            <MembershipBanner
              testID={ProHubTestIds.MEMBERSHIP_BANNER}
              model={membershipBanner}
              onAction={handleMembershipAlertAction}
              isActionBusy={isResuming || isCheckingBalance}
              actionErrorMessage={resumeErrorMessage}
              rate={ratePercentFormatted}
            />

            <MembershipHero
              amount={formatSignedEarnings(totalInterest)}
              privacyMode={privacyMode}
              onPress={handleOpenMembershipValue}
            />
          </Box>

          <Box className="mb-7 mt-9">
            <SectionDivider marginVertical={0} />
          </Box>

          {showUnlockMoreValue && (
            <>
              <UnlockMoreValue
                onPress={handleGetCard}
                isSubscriptionTrialing={isTrialing}
                showBannerBackground={!isLowEndDevice}
                cashbackRate={formatPercent(MOCK_PRO_HUB_STATS.musdBackRate)}
              />

              <Box className="mb-7 mt-8">
                <SectionDivider marginVertical={0} />
              </Box>
            </>
          )}

          <Box testID={ProHubTestIds.YOUR_BENEFITS_SECTION}>
            <Box className="gap-y-6">
              <Text
                variant={TextVariant.HeadingLg}
                color={TextColor.TextDefault}
                accessibilityRole="header"
                testID={ProHubTestIds.YOUR_BENEFITS_TITLE}
              >
                {strings('pro_hub.your_benefits.title')}
              </Text>
              <Box className="gap-y-8">
                <MoneyCard
                  title={strings('pro_hub.your_benefits.money')}
                  apyLabel={strings('pro_hub.your_benefits.apy', {
                    apy: moneyBalanceApy,
                  })}
                  balance={moneyBalanceText}
                  isBalanceEmpty={isMoneyEmpty}
                  statusLabel={moneyStatus}
                  statusTone={moneyStatusTone}
                  onStatusPress={
                    moneyStatusTone === 'primary'
                      ? handleMoneyUpsellPress
                      : undefined
                  }
                  availableLabel={moneyAvailable}
                  privacyMode={privacyMode}
                  message={
                    moneyUpsell ? (
                      <MoneyUpsellMessage
                        model={moneyUpsell}
                        privacyMode={privacyMode}
                        onPress={handleMoneyUpsellPress}
                        testID={ProHubTestIds.MONEY_UPSELL}
                      />
                    ) : undefined
                  }
                  onPress={handleOpenMoneyEarnings}
                  testID={ProHubTestIds.BENEFIT_ROW('money')}
                />
                <BenefitRow
                  title={strings('pro_hub.your_benefits.card')}
                  headerLabel={strings('pro_hub.your_benefits.back', {
                    rate: formatPercent(MOCK_PRO_HUB_STATS.musdBackRate),
                  })}
                  // TODO: placeholder. The bar stays empty until card spend data
                  // is integrated. Then pass the share of the allowance spent.
                  progressPercent={0}
                  used={isTrialing ? undefined : cardAvailable}
                  trailing={cardTrailing}
                  trailingTone={isTrialing ? 'alternative' : 'success'}
                  onPress={handleOpenCardEarnings}
                  testID={ProHubTestIds.BENEFIT_ROW('card')}
                />
                <MemberPricingOnTrades onItemPress={handleOpenTradeAllowance} />
              </Box>
            </Box>
          </Box>

          <Box className="mb-8 mt-11">
            <SectionDivider marginVertical={0} />
          </Box>

          <Box testID={ProHubTestIds.ALSO_INCLUDED_SECTION}>
            <Box className="gap-y-4">
              <Text
                variant={TextVariant.HeadingLg}
                color={TextColor.TextDefault}
                accessibilityRole="header"
              >
                {strings('pro_hub.also_included.title')}
              </Text>
              <Box>
                {ALSO_INCLUDED_ITEMS.map((item) => (
                  <AlsoIncludedRow
                    key={item.id}
                    item={item}
                    onPress={() => handleOpenDetail(item.route)}
                    testID={ProHubTestIds.ALSO_INCLUDED_ROW(item.id)}
                  />
                ))}
              </Box>
            </Box>
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              className="mb-6 mt-8"
              testID={ProHubTestIds.DISCLAIMER_TEXT}
            >
              {strings('pro_hub.also_included.disclaimer')}
            </Text>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              onPress={handleManageMembership}
              isFullWidth
              testID={ProHubTestIds.MANAGE_BUTTON}
            >
              {strings('pro_hub.manage_membership')}
            </Button>
          </Box>
        </PullToRefreshScrollView>
      )}
      {isResumedSheetVisible && (
        <ResumeMembershipSheet
          apy={moneyBalanceApy}
          rate={formatPercent(MOCK_PRO_HUB_STATS.musdBackRate)}
          onClose={dismissResumedSheet}
        />
      )}
    </SafeAreaView>
  );
};

export default ProHub;
