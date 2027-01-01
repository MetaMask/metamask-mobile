import React, { useCallback, type ReactNode } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  Box,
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
import useMoneyAccountBalance from '../../../../UI/Money/hooks/useMoneyAccountBalance';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import { useProHubEarnings } from '../../hooks/useProHubEarnings';
import {
  formatUsd,
  formatWholeUsd,
  hasPositiveEarnings,
} from '../../ProHub.utils';
import { toProgressPercent } from '../../components/MemberPricingOnTrades/TradeAllowanceRow.utils';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  SwapBridgeNavigationLocation,
  useSwapBridgeNavigation,
} from '../../../../UI/Bridge/hooks/useSwapBridgeNavigation';
import {
  PredictEventValues,
  usePredictEntryActions,
} from '../../../../UI/PredictNext';
import { selectPerpsEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import ProHubDetailLayout from './ProHubDetailLayout';
import { useLeaveProHub } from './useLeaveProHub';
import ProHubDetailHero from './ProHubDetailHero';
import ProHubDetailKeyValueRow from './ProHubDetailKeyValueRow';
import ProHubDetailOffer from './ProHubDetailOffer';
import ProHubDetailProgress from './ProHubDetailProgress';
import EarningsLoadingSkeleton from './EarningsLoadingSkeleton';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

/** Shown in a value column when the live rate is not available. */
const NO_RATE_PLACEHOLDER = '—';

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
  emptyHint?: string;
  offerTitle: string;
  offerBody?: string;
  /** Part of the offer body that is shown in green. */
  highlight?: string;
  rows: EarningsRow[];
  /** Spacing above the rows section. Defaults to 36px (mt-9). */
  rowsClassName?: string;
  progress?: EarningsProgress;
  /** Small grey note under the rows. */
  footnote?: string;
  ctaLabel: string;
  /** Optional caption shown centered above the CTA button. */
  ctaHint?: string;
  /** Leave empty to hide the CTA button. */
  onCtaPress?: () => void;
  testID: string;
  /** True while the data behind the copy loads. Shows a skeleton, not copy. */
  isLoading?: boolean;
  isAllowanceUnavailable?: boolean;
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
  rowsClassName = 'mt-9',
  progress,
  footnote,
  ctaLabel,
  ctaHint,
  onCtaPress,
  testID,
  isLoading = false,
  isAllowanceUnavailable = false,
  children,
}: EarningsScreenProps) => (
  <ProHubDetailLayout
    title={title}
    testID={testID}
    contentClassName="px-4 pt-4 pb-6"
    cta={
      onCtaPress
        ? { label: ctaLabel, onPress: onCtaPress, hint: ctaHint }
        : undefined
    }
  >
    <ProHubDetailHero
      label={heroLabel}
      value={isLoading ? NO_RATE_PLACEHOLDER : total}
      screenTestId={testID}
      className="gap-y-2"
    >
      {isLoading || hasPositiveEarnings(total) || !emptyHint ? null : (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.HERO_HINT(testID)}
        >
          {emptyHint}
        </Text>
      )}
    </ProHubDetailHero>

    {isAllowanceUnavailable && (
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        className="mt-6"
      >
        {strings('pro_hub.member_pricing.unavailable')}
      </Text>
    )}
    {!isAllowanceUnavailable && isLoading && (
      <EarningsLoadingSkeleton screenTestId={testID} />
    )}
    {!isAllowanceUnavailable && !isLoading && (
      <>
        <ProHubDetailOffer
          title={offerTitle}
          body={offerBody}
          highlight={highlight}
          screenTestId={testID}
          className="mt-6"
        />

        <Box className={rowsClassName}>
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
      </>
    )}

    {children}
  </ProHubDetailLayout>
);

const buildResetsRow = (resetDate: string | undefined): EarningsRow[] =>
  resetDate
    ? [
        {
          id: 'resets',
          label: strings('pro_hub.details.allowance_resets'),
          value: resetDate,
        },
      ]
    : [];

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
  resetDate: string | undefined;
  usedLabel: string;
}): { rows: EarningsRow[]; progress: EarningsProgress } => ({
  rows: [
    {
      id: 'left',
      label: strings('pro_hub.details.left_before_fees'),
      value: formatUsd(left),
    },
    ...buildResetsRow(resetDate),
    {
      id: 'used',
      label: usedLabel,
      value: formatUsd(used),
      secondaryValue: formatUsd(allowance),
    },
  ],
  progress: { percent: toProgressPercent(used, allowance), label: usedLabel },
});

const getMoneyOfferTitle = (earned: boolean, rate: string | undefined) => {
  if (earned) {
    return rate === undefined
      ? strings('pro_hub.details.money_offer_title_unavailable')
      : strings('pro_hub.details.money_offer_title', { rate });
  }
  return rate === undefined
    ? strings('pro_hub.details.money_offer_title_empty_unavailable')
    : strings('pro_hub.details.money_offer_title_empty', { rate });
};

const getCardOfferBody = (earned: boolean, rateLabel: string | undefined) => {
  if (earned) {
    return undefined;
  }
  return rateLabel === undefined
    ? strings('pro_hub.details.card_offer_body_unavailable')
    : strings('pro_hub.details.card_offer_body', { apy: rateLabel });
};

export const MoneyEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { money } = useProHubEarnings();
  // The Pro Hub screen under this one already polls the rate.
  const { ratePercentFormatted: rate, vaultRateQuery } =
    useMoneyPremiumVaultRate({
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
  // The offer text reads the current balance, not lifetime interest. A member
  // who withdrew everything is no longer earning, even if interest was earned.
  const { tokenTotal, isBalanceLoading } = useMoneyAccountBalance({
    refetchInterval: 0,
  });
  const isEarningNow = tokenTotal ? tokenTotal.gt(0) : earned;
  // Copy that names a rate or a balance must wait for both reads.
  const isLoading = isBalanceLoading || (vaultRateQuery?.isLoading ?? false);
  const offerTitle = getMoneyOfferTitle(isEarningNow, rate);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.money_earnings')}
      heroLabel={strings('pro_hub.details.earned_with_orange')}
      total={money}
      offerTitle={offerTitle}
      offerBody={
        isEarningNow
          ? undefined
          : strings('pro_hub.details.money_offer_body_empty')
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
          label: strings('pro_hub.details.your_rate'),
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
      rowsClassName="mt-6"
      footnote={strings('pro_hub.details.money_risk')}
      isLoading={isLoading}
      ctaLabel={strings('pro_hub.details.go_to_money')}
      ctaHint={earned ? strings('pro_hub.details.money_cta_hint') : undefined}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.MONEY_EARNINGS}
    />
  );
};

export const CardEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { card } = useProHubEarnings();
  // The Pro Hub screen under this one already polls the rate.
  const { ratePercentFormatted: rate, vaultRateQuery } =
    useMoneyPremiumVaultRate({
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
  const earned = hasPositiveEarnings(card);
  const { resetDate } = useProHubBenefitDetails();
  const used = MOCK_BENEFIT_DETAILS.cardSpendThisMonth;
  const monthlyAllowance = CARD_SPEND_ALLOWANCE_USD.monthly;
  const left = Math.max(0, monthlyAllowance - used);
  const screenTestId = ProHubDetailTestIds.CARD_EARNINGS;

  return (
    <EarningsScreen
      title={strings('pro_hub.details.card_earnings')}
      heroLabel={strings('pro_hub.details.earned_with_orange')}
      total={card}
      offerTitle={strings(
        earned
          ? 'pro_hub.details.card_offer_title'
          : 'pro_hub.details.card_offer_title_empty',
      )}
      offerBody={getCardOfferBody(earned, rateLabel)}
      rows={
        earned
          ? [
              {
                id: 'left',
                label: strings('pro_hub.details.left_on_eligible_spend'),
                value: formatUsd(left),
              },
              ...buildResetsRow(resetDate),
              {
                id: 'purchases',
                label: strings('pro_hub.details.purchases_this_month'),
                value: formatUsd(used),
                secondaryValue: formatUsd(monthlyAllowance),
              },
            ]
          : [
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
            ]
      }
      progress={
        earned
          ? {
              percent: toProgressPercent(used, monthlyAllowance),
              label: strings('pro_hub.details.purchases_this_month'),
            }
          : undefined
      }
      ctaLabel={strings(
        earned
          ? 'pro_hub.details.go_to_card'
          : 'pro_hub.details.get_orange_card',
      )}
      isLoading={vaultRateQuery?.isLoading ?? false}
      onCtaPress={handlePress}
      testID={screenTestId}
    >
      {earned ? null : (
        <>
          <Box className="mt-16 gap-y-2 pt-2">
            <Text
              variant={TextVariant.HeadingSm}
              color={TextColor.TextDefault}
              accessibilityRole="header"
              testID={ProHubDetailTestIds.FEES_TITLE(screenTestId)}
            >
              {strings('pro_hub.details.card_fees_title')}
            </Text>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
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
        </>
      )}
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
  const {
    getAllowance,
    resetDate,
    isLoading: isAllowanceLoading,
    isUnavailable,
  } = useProHubBenefitDetails();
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
      offerTitle={strings('pro_hub.details.swaps_offer_title')}
      offerBody={strings('pro_hub.details.swaps_offer_body', {
        left: amountLeft,
      })}
      highlight={amountLeft}
      rows={allowanceView.rows}
      progress={allowanceView.progress}
      isLoading={isAllowanceLoading}
      isAllowanceUnavailable={isUnavailable}
      ctaLabel={strings('pro_hub.details.go_to_swaps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.SWAPS_EARNINGS}
    />
  );
};

export const PredictEarnings = () => {
  const { openPredict } = usePredictEntryActions();
  const { predict } = useProHubEarnings();
  const {
    getAllowance,
    resetDate,
    isLoading: isAllowanceLoading,
    isUnavailable,
  } = useProHubBenefitDetails();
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
      rows={[
        {
          id: 'allowance',
          label: strings('pro_hub.details.fee_free_trades'),
          value: strings('pro_hub.details.trades_every_month', {
            count: allowance,
          }),
        },
        ...buildResetsRow(resetDate),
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
      isLoading={isAllowanceLoading}
      isAllowanceUnavailable={isUnavailable}
      ctaLabel={strings('pro_hub.details.go_to_predict')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PREDICT_EARNINGS}
    />
  );
};

export const PerpsEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const { perps } = useProHubEarnings();
  const {
    getAllowance,
    resetDate,
    isLoading: isAllowanceLoading,
    isUnavailable,
  } = useProHubBenefitDetails();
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

  const saved = hasPositiveEarnings(perps);
  const amountLeft = strings('pro_hub.details.amount_left', {
    amount: formatWholeUsd(left),
  });

  return (
    <EarningsScreen
      title={strings('pro_hub.details.perps_earnings')}
      heroLabel={strings('pro_hub.details.saved_with_orange')}
      total={perps}
      emptyHint={strings('pro_hub.details.perps_empty_hint')}
      offerTitle={strings('pro_hub.details.perps_offer_title')}
      offerBody={
        saved
          ? strings('pro_hub.details.perps_offer_body', {
              left: amountLeft,
            })
          : strings('pro_hub.details.perps_offer_body_empty', {
              allowance: formatWholeUsd(allowance),
            })
      }
      highlight={saved ? amountLeft : undefined}
      rows={allowanceView.rows}
      progress={allowanceView.progress}
      isLoading={isAllowanceLoading}
      isAllowanceUnavailable={isUnavailable}
      ctaLabel={strings('pro_hub.details.go_to_perps')}
      onCtaPress={isPerpsEnabled ? handlePress : undefined}
      testID={ProHubDetailTestIds.PERPS_EARNINGS}
    />
  );
};
