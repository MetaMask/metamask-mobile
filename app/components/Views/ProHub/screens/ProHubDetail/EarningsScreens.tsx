import React, { useCallback, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  CARD_SPEND_ALLOWANCE_USD,
  MOCK_BENEFIT_DETAILS,
  MONEY_STANDARD_APY_PERCENT,
  TRADE_ALLOWANCE_IDS,
} from '../../ProHub.constants';
import useMoneyPremiumVaultRate from '../../../../UI/Money/hooks/useMoneyPremiumVaultRate';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import { useProHubEarnings } from '../../hooks/useProHubEarnings';
import {
  formatUsd,
  formatWholeUsd,
  hasPositiveEarnings,
} from '../../ProHub.utils';
import { toProgressPercent } from '../../components/MemberPricingOnTrades/TradeAllowanceRow.utils';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  SwapBridgeNavigationLocation,
  useSwapBridgeNavigation,
} from '../../../../UI/Bridge/hooks/useSwapBridgeNavigation';
import {
  PredictEventValues,
  usePredictEntryActions,
} from '../../../../UI/PredictNext';
import ProHubDetailLayout from './ProHubDetailLayout';
import { useLeaveProHub } from './useLeaveProHub';
import ProHubDetailHero from './ProHubDetailHero';
import ProHubDetailKeyValueRow from './ProHubDetailKeyValueRow';
import ProHubDetailOffer from './ProHubDetailOffer';
import ProHubDetailProgress from './ProHubDetailProgress';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface EarningsRow {
  id: string;
  label: string;
  value: string;
  /** Grey text after the value, such as the allowance. */
  secondaryValue?: string;
}

interface EarningsProgress {
  /** Share of the allowance that is used, from 0 to 100. */
  percent: number;
  label: string;
}

interface EarningsScreenProps {
  title: string;
  /** Label above the amount: "Earned with Orange" or "Saved with Orange". */
  heroLabel: string;
  /** Formatted amount with no leading plus. */
  total: string;
  /** Line under a zero amount that tells the user how to start. */
  emptyHint: string;
  offerTitle: string;
  offerBody: string;
  /** Part of the offer body that is shown in green. */
  highlight?: string;
  rows: EarningsRow[];
  progress?: EarningsProgress;
  /** Small grey note under the rows. */
  footnote?: string;
  ctaLabel: string;
  onCtaPress: () => void;
  testID: string;
  /** Extra sections under the rows. */
  children?: ReactNode;
}

const EarningsScreen = ({
  title,
  heroLabel,
  total,
  emptyHint,
  offerTitle,
  offerBody,
  highlight,
  rows,
  progress,
  footnote,
  ctaLabel,
  onCtaPress,
  testID,
  children,
}: EarningsScreenProps) => (
  <ProHubDetailLayout
    title={title}
    testID={testID}
    contentClassName="px-4 pt-4 pb-6"
    cta={{ label: ctaLabel, onPress: onCtaPress }}
  >
    <ProHubDetailHero
      label={heroLabel}
      value={total}
      screenTestId={testID}
      className="gap-y-2"
    >
      {hasPositiveEarnings(total) ? null : (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.HERO_HINT(testID)}
        >
          {emptyHint}
        </Text>
      )}
    </ProHubDetailHero>

    <ProHubDetailOffer
      title={offerTitle}
      body={offerBody}
      highlight={highlight}
      screenTestId={testID}
      className="mt-6"
    />

    <Box className="mt-6">
      {rows.map((row) => (
        <ProHubDetailKeyValueRow
          key={row.id}
          label={row.label}
          value={row.value}
          secondaryValue={row.secondaryValue}
          testID={ProHubDetailTestIds.DETAIL_ROW(testID, row.id)}
          valueTestID={ProHubDetailTestIds.DETAIL_ROW_VALUE(testID, row.id)}
        />
      ))}
      {progress ? (
        <Box className="mt-1">
          <ProHubDetailProgress
            percent={progress.percent}
            accessibilityLabel={progress.label}
            testID={ProHubDetailTestIds.PROGRESS(testID)}
          />
        </Box>
      ) : null}
    </Box>

    {footnote ? (
      <Text
        variant={TextVariant.BodyXs}
        color={TextColor.TextAlternative}
        className="mt-6"
        testID={ProHubDetailTestIds.FOOTNOTE(testID)}
      >
        {footnote}
      </Text>
    ) : null}

    {children}
  </ProHubDetailLayout>
);

/** Shown in a value column when the live rate is not available. */
const NO_RATE_PLACEHOLDER = '—';

/**
 * Rows and bar for a dollar allowance. Swaps and Perps show the same rows, so
 * only the label of the used row changes.
 */
const buildCurrencyAllowanceView = ({
  used,
  allowance,
  left,
  resetDate,
  usedLabel,
}: {
  used: number;
  allowance: number;
  left: number;
  resetDate: string;
  usedLabel: string;
}): { rows: EarningsRow[]; progress: EarningsProgress } => ({
  rows: [
    {
      id: 'left',
      label: strings('pro_hub.details.left_before_fees'),
      value: formatUsd(left),
    },
    {
      id: 'resets',
      label: strings('pro_hub.details.allowance_resets'),
      value: resetDate,
    },
    {
      id: 'used',
      label: usedLabel,
      value: formatUsd(used),
      secondaryValue: formatUsd(allowance),
    },
  ],
  progress: { percent: toProgressPercent(used, allowance), label: usedLabel },
});

export const MoneyEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { money } = useProHubEarnings();
  // The Pro Hub screen under this one already polls the rate.
  const { ratePercentFormatted: rate } = useMoneyPremiumVaultRate({
    refetchInterval: false,
  });
  const handlePress = useCallback(() => {
    // `pop: true` returns to the Home that is already in the stack. Without
    // it, a new Home opens first and shows the accounts menu before Money.
    navigation.navigate(
      Routes.HOME_TABS,
      {
        screen: Routes.MONEY.ROOT,
        params: { screen: Routes.MONEY.HOME },
      },
      { pop: true },
    );
  }, [navigation]);
  const earned = hasPositiveEarnings(money);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.money_earnings')}
      heroLabel={strings('pro_hub.details.earned_with_orange')}
      total={money}
      emptyHint={strings('pro_hub.details.money_empty_hint')}
      offerTitle={
        rate === undefined
          ? strings('pro_hub.details.money_offer_title_unavailable')
          : strings('pro_hub.details.money_offer_title', { rate })
      }
      offerBody={
        rate === undefined
          ? strings('pro_hub.details.money_offer_body_unavailable')
          : strings('pro_hub.details.money_offer_body', { rate })
      }
      rows={[
        {
          id: 'standard',
          label: strings('pro_hub.details.standard_rate'),
          value: strings('pro_hub.details.apy_up_to', {
            apy: `${MONEY_STANDARD_APY_PERCENT}%`,
          }),
        },
        {
          id: 'member',
          label: strings('pro_hub.details.member_rate'),
          value:
            rate === undefined
              ? NO_RATE_PLACEHOLDER
              : strings('pro_hub.details.apy_up_to', { apy: rate }),
        },
        ...(earned
          ? [
              {
                id: 'month',
                label: strings('pro_hub.details.earned_this_month'),
                value: MOCK_BENEFIT_DETAILS.moneyEarnedThisMonth,
              },
            ]
          : []),
      ]}
      footnote={strings('pro_hub.details.money_risk')}
      ctaLabel={strings('pro_hub.details.go_to_money')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.MONEY_EARNINGS}
    />
  );
};

export const CardEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { card } = useProHubEarnings();
  // The Pro Hub screen under this one already polls the rate.
  const { ratePercentFormatted: rate } = useMoneyPremiumVaultRate({
    refetchInterval: false,
  });
  const rateLabel =
    rate === undefined
      ? undefined
      : strings('pro_hub.your_benefits.apy', { apy: rate });
  const leaveProHub = useLeaveProHub();
  const handlePress = useCallback(() => {
    // Card is inside Home, so name Home first. `pop: true` returns to the Home
    // that is already in the stack instead of pushing a second one.
    leaveProHub(() =>
      navigation.navigate(
        Routes.ONBOARDING.HOME_NAV,
        { screen: Routes.CARD.ROOT },
        { pop: true },
      ),
    );
  }, [leaveProHub, navigation]);
  // TODO: point to the card eligibility article once it exists.
  const handleEligiblePress = useCallback(() => {
    navigation.navigate(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: METAMASK_SUPPORT_URL,
        title: strings('pro_hub.details.card_eligible'),
      },
    });
  }, [navigation]);
  const earned = hasPositiveEarnings(card);
  const used = MOCK_BENEFIT_DETAILS.cardSpendThisYear;
  const screenTestId = ProHubDetailTestIds.CARD_EARNINGS;

  return (
    <EarningsScreen
      title={strings('pro_hub.details.card_earnings')}
      heroLabel={strings('pro_hub.details.earned_with_orange')}
      total={card}
      emptyHint={strings('pro_hub.details.card_empty_hint')}
      offerTitle={strings('pro_hub.details.card_offer_title')}
      offerBody={
        rateLabel === undefined
          ? strings('pro_hub.details.card_offer_body_unavailable')
          : strings('pro_hub.details.card_offer_body', { apy: rateLabel })
      }
      highlight={rateLabel}
      rows={[
        {
          id: 'monthly',
          label: strings('pro_hub.details.monthly_members'),
          value: strings('pro_hub.details.up_to_a_month', {
            amount: formatWholeUsd(CARD_SPEND_ALLOWANCE_USD.monthly),
          }),
        },
        {
          id: 'annual',
          label: strings('pro_hub.details.annual_members'),
          value: strings('pro_hub.details.up_to_a_year', {
            amount: formatWholeUsd(CARD_SPEND_ALLOWANCE_USD.annual),
          }),
        },
        ...(earned
          ? [
              {
                id: 'purchases',
                label: strings('pro_hub.details.purchases_this_year'),
                value: formatUsd(used),
                secondaryValue: formatUsd(CARD_SPEND_ALLOWANCE_USD.annual),
              },
            ]
          : []),
      ]}
      progress={
        earned
          ? {
              percent: toProgressPercent(used, CARD_SPEND_ALLOWANCE_USD.annual),
              label: strings('pro_hub.details.purchases_this_year'),
            }
          : undefined
      }
      ctaLabel={strings('pro_hub.details.go_to_card')}
      onCtaPress={handlePress}
      testID={screenTestId}
    >
      <Pressable
        onPress={handleEligiblePress}
        accessibilityRole="button"
        testID={ProHubDetailTestIds.ELIGIBLE_ROW(screenTestId)}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="mt-6 h-10 gap-x-3 py-2"
        >
          <Icon
            name={IconName.Info}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            className="flex-1"
          >
            {strings('pro_hub.details.card_eligible')}
          </Text>
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
        </Box>
      </Pressable>

      <Box className="mt-3 gap-y-2">
        <Text
          variant={TextVariant.HeadingSm}
          color={TextColor.TextDefault}
          accessibilityRole="header"
          testID={ProHubDetailTestIds.FEES_TITLE(screenTestId)}
        >
          {strings('pro_hub.details.card_fees_title')}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('pro_hub.details.card_fees_body')}
        </Text>
      </Box>
      <Text
        variant={TextVariant.BodyXs}
        color={TextColor.TextAlternative}
        className="mt-1"
        testID={ProHubDetailTestIds.FOOTNOTE(screenTestId)}
      >
        {strings('pro_hub.details.card_region_note')}
      </Text>
    </EarningsScreen>
  );
};

export const SwapsEarnings = () => {
  const { goToSwaps } = useSwapBridgeNavigation({
    location: SwapBridgeNavigationLocation.MainView,
    sourcePage: 'ProHub',
    skipActionButtonClickTracking: true,
  });
  const leaveProHub = useLeaveProHub();
  // Call with no arguments. A press event passed as the first argument would
  // read as a source token and break the chain lookup.
  const handlePress = useCallback(() => {
    leaveProHub(() => goToSwaps());
  }, [goToSwaps, leaveProHub]);
  const { swaps } = useProHubEarnings();
  const { getAllowance, resetDate } = useProHubBenefitDetails();
  const { used, allowance, left } = getAllowance(TRADE_ALLOWANCE_IDS.SWAPS);
  const allowanceView = buildCurrencyAllowanceView({
    used,
    allowance,
    left,
    resetDate,
    usedLabel: strings('pro_hub.details.swaps_this_month'),
  });
  const amountLeft = strings('pro_hub.details.amount_left', {
    amount: formatWholeUsd(left),
  });

  return (
    <EarningsScreen
      title={strings('pro_hub.details.swaps_earnings')}
      heroLabel={strings('pro_hub.details.saved_with_orange')}
      total={swaps}
      emptyHint={strings('pro_hub.details.swaps_empty_hint')}
      offerTitle={strings('pro_hub.details.swaps_offer_title', {
        allowance: formatWholeUsd(allowance),
      })}
      offerBody={strings('pro_hub.details.swaps_offer_body', {
        left: amountLeft,
      })}
      highlight={amountLeft}
      rows={allowanceView.rows}
      progress={allowanceView.progress}
      ctaLabel={strings('pro_hub.details.go_to_swaps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.SWAPS_EARNINGS}
    />
  );
};

export const PredictEarnings = () => {
  const { openPredict } = usePredictEntryActions();
  const { predict } = useProHubEarnings();
  const { getAllowance, resetDate } = useProHubBenefitDetails();
  const { used, allowance, left } = getAllowance(TRADE_ALLOWANCE_IDS.PREDICT);
  const leaveProHub = useLeaveProHub();
  const handlePress = useCallback(() => {
    // `pop: true` returns to the stack that is already open. Without it, Home
    // shows before Predict.
    leaveProHub(() =>
      openPredict(
        {
          type: 'home',
          entryPoint: PredictEventValues.ENTRY_POINT.HOMESCREEN_PILL,
        },
        { pop: true },
      ),
    );
  }, [leaveProHub, openPredict]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.predict_earnings')}
      heroLabel={strings('pro_hub.details.saved_with_orange')}
      total={predict}
      emptyHint={strings('pro_hub.details.predict_empty_hint')}
      offerTitle={strings('pro_hub.details.predict_offer_title')}
      offerBody={strings('pro_hub.details.predict_offer_body')}
      rows={[
        {
          id: 'allowance',
          label: strings('pro_hub.details.fee_free_trades'),
          value: strings('pro_hub.details.trades_every_month', {
            count: allowance,
          }),
        },
        {
          id: 'resets',
          label: strings('pro_hub.details.allowance_resets'),
          value: resetDate,
        },
        {
          id: 'left',
          label: strings('pro_hub.details.left_this_month'),
          value: strings(
            left === 1
              ? 'pro_hub.details.trade_available'
              : 'pro_hub.details.trades_available',
            { count: left },
          ),
        },
      ]}
      progress={{
        percent: toProgressPercent(used, allowance),
        label: strings('pro_hub.details.left_this_month'),
      }}
      footnote={strings('pro_hub.details.predict_footnote')}
      ctaLabel={strings('pro_hub.details.go_to_predict')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PREDICT_EARNINGS}
    />
  );
};

export const PerpsEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { perps } = useProHubEarnings();
  const { getAllowance, resetDate } = useProHubBenefitDetails();
  const { used, allowance, left } = getAllowance(TRADE_ALLOWANCE_IDS.PERPS);
  const allowanceView = buildCurrencyAllowanceView({
    used,
    allowance,
    left,
    resetDate,
    usedLabel: strings('pro_hub.details.perps_this_month'),
  });
  const leaveProHub = useLeaveProHub();
  const handlePress = useCallback(() => {
    // `pop: true` returns to the stack that is already open. Without it, Home
    // shows before Perps.
    leaveProHub(() =>
      navigation.navigate(
        Routes.PERPS.ROOT,
        { screen: Routes.PERPS.MARKET_LIST },
        { pop: true },
      ),
    );
  }, [leaveProHub, navigation]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.perps_earnings')}
      heroLabel={strings('pro_hub.details.saved_with_orange')}
      total={perps}
      emptyHint={strings('pro_hub.details.perps_empty_hint')}
      offerTitle={strings('pro_hub.details.perps_offer_title', {
        allowance: formatWholeUsd(allowance),
      })}
      offerBody={strings('pro_hub.details.perps_offer_body')}
      rows={allowanceView.rows}
      progress={allowanceView.progress}
      ctaLabel={strings('pro_hub.details.go_to_perps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PERPS_EARNINGS}
    />
  );
};
