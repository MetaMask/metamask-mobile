import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
import {
  MOCK_BENEFIT_DETAILS,
  TRADE_ALLOWANCE_IDS,
} from '../../ProHub.constants';
import { useProHubBenefitDetails } from '../../hooks/useProHubBenefitDetails';
import { useProHubEarnings } from '../../hooks/useProHubEarnings';
import {
  formatSignedEarnings,
  formatWholeUsd,
  hasPositiveEarnings,
} from '../../ProHub.utils';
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
import ProHubDetailLayout from './ProHubDetailLayout';
import { trimMainStackToHome } from './trimMainStackToHome';
import ProHubDetailBody from './ProHubDetailBody';
import ProHubDetailHero from './ProHubDetailHero';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface EarningsScreenProps {
  title: string;
  /** Label above the amount: "Total earned" or "Total saved". */
  totalLabel: string;
  /** Formatted amount with no leading plus. */
  total: string;
  paragraphs: string[];
  ctaLabel: string;
  onCtaPress: () => void;
  testID: string;
}

const EarningsScreen = ({
  title,
  totalLabel,
  total,
  paragraphs,
  ctaLabel,
  onCtaPress,
  testID,
}: EarningsScreenProps) => (
  <ProHubDetailLayout
    title={title}
    testID={testID}
    cta={{ label: ctaLabel, onPress: onCtaPress }}
  >
    <ProHubDetailHero label={totalLabel} value={total} screenTestId={testID} />
    <ProHubDetailBody
      paragraphs={paragraphs}
      screenTestId={testID}
      className="mt-6"
    />
  </ProHubDetailLayout>
);

export const MoneyEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { money } = useProHubEarnings();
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

  return (
    <EarningsScreen
      title={strings('pro_hub.details.money_earnings')}
      totalLabel={strings('pro_hub.details.total_earned')}
      total={money}
      paragraphs={[
        hasPositiveEarnings(money)
          ? strings('pro_hub.details.money_filled', {
              total: money,
              month: MOCK_BENEFIT_DETAILS.moneyEarnedThisMonth,
            })
          : strings('pro_hub.details.money_empty'),
        strings('pro_hub.details.money_risk'),
      ]}
      ctaLabel={strings('pro_hub.details.go_to_money')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.MONEY_EARNINGS}
    />
  );
};

export const CardEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { card } = useProHubEarnings();
  const handlePress = useCallback(() => {
    // Card is inside Home, so name Home first. Same as the Get card button.
    navigation.navigate(Routes.ONBOARDING.HOME_NAV, {
      screen: Routes.CARD.ROOT,
    });
  }, [navigation]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.card_earnings')}
      totalLabel={strings('pro_hub.details.total_earned')}
      total={card}
      paragraphs={[
        hasPositiveEarnings(card)
          ? strings('pro_hub.details.card_filled', {
              total: card,
              used: MOCK_BENEFIT_DETAILS.cardSpendThisYear,
            })
          : strings('pro_hub.details.card_empty'),
        strings('pro_hub.details.card_fees'),
      ]}
      ctaLabel={strings('pro_hub.details.go_to_card')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.CARD_EARNINGS}
    />
  );
};

export const SwapsEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { goToSwaps } = useSwapBridgeNavigation({
    location: SwapBridgeNavigationLocation.MainView,
    sourcePage: 'ProHub',
    skipActionButtonClickTracking: true,
  });
  // Call with no arguments. A press event passed as the first argument would
  // read as a source token and break the chain lookup.
  const handlePress = useCallback(() => {
    trimMainStackToHome(navigation);
    goToSwaps();
  }, [goToSwaps, navigation]);
  const { swaps } = useProHubEarnings();
  const { getAllowance, resetPhrase } = useProHubBenefitDetails();
  const { used, allowance, left } = getAllowance(TRADE_ALLOWANCE_IDS.SWAPS);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.swaps_earnings')}
      totalLabel={strings('pro_hub.details.total_saved')}
      total={swaps}
      paragraphs={[
        strings(
          hasPositiveEarnings(swaps)
            ? 'pro_hub.details.swaps_filled'
            : 'pro_hub.details.swaps_empty',
          {
            saved: formatSignedEarnings(swaps),
            allowance: formatWholeUsd(allowance),
            used: formatWholeUsd(used),
            left: formatWholeUsd(left),
            reset: resetPhrase,
          },
        ),
      ]}
      ctaLabel={strings('pro_hub.details.go_to_swaps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.SWAPS_EARNINGS}
    />
  );
};

export const PredictEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { openPredict } = usePredictEntryActions();
  const { predict } = useProHubEarnings();
  const { getAllowance, resetPhrase } = useProHubBenefitDetails();
  const { used, left } = getAllowance(TRADE_ALLOWANCE_IDS.PREDICT);
  const filledKey =
    used > 0
      ? 'pro_hub.details.predict_filled_used'
      : 'pro_hub.details.predict_filled';
  const handlePress = useCallback(() => {
    // `pop: true` returns to the stack that is already open. Without it, Home
    // shows before Predict.
    trimMainStackToHome(navigation);
    openPredict(
      {
        type: 'home',
        entryPoint: PredictEventValues.ENTRY_POINT.HOMESCREEN_PILL,
      },
      { pop: true },
    );
  }, [navigation, openPredict]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.predict_earnings')}
      totalLabel={strings('pro_hub.details.total_saved')}
      total={predict}
      paragraphs={[
        strings(
          hasPositiveEarnings(predict)
            ? filledKey
            : 'pro_hub.details.predict_empty',
          {
            saved: formatSignedEarnings(predict),
            left,
            reset: resetPhrase,
          },
        ),
      ]}
      ctaLabel={strings('pro_hub.details.go_to_predict')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PREDICT_EARNINGS}
    />
  );
};

export const PerpsEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { perps } = useProHubEarnings();
  const { getAllowance, resetPhrase } = useProHubBenefitDetails();
  const { used, allowance, left } = getAllowance(TRADE_ALLOWANCE_IDS.PERPS);
  const handlePress = useCallback(() => {
    // `pop: true` returns to the stack that is already open. Without it, Home
    // shows before Perps.
    trimMainStackToHome(navigation);
    navigation.navigate(
      Routes.PERPS.ROOT,
      { screen: Routes.PERPS.MARKET_LIST },
      { pop: true },
    );
  }, [navigation]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.perps_earnings')}
      totalLabel={strings('pro_hub.details.total_saved')}
      total={perps}
      paragraphs={[
        strings(
          hasPositiveEarnings(perps)
            ? 'pro_hub.details.perps_filled'
            : 'pro_hub.details.perps_empty',
          {
            saved: formatSignedEarnings(perps),
            allowance: formatWholeUsd(allowance),
            used: formatWholeUsd(used),
            left: formatWholeUsd(left),
            reset: resetPhrase,
          },
        ),
      ]}
      ctaLabel={strings('pro_hub.details.go_to_perps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PERPS_EARNINGS}
    />
  );
};
