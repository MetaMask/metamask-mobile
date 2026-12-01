import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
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
import ProHubDetailPlaceholder from './ProHubDetailPlaceholder';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface EarningsScreenProps {
  title: string;
  ctaLabel: string;
  onCtaPress: () => void;
  testID: string;
}

const EarningsScreen = ({
  title,
  ctaLabel,
  onCtaPress,
  testID,
}: EarningsScreenProps) => (
  <ProHubDetailLayout
    title={title}
    testID={testID}
    cta={{ label: ctaLabel, onPress: onCtaPress }}
  >
    <ProHubDetailPlaceholder screenTestId={testID} className="mt-0.5" />
  </ProHubDetailLayout>
);

export const MoneyEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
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
      ctaLabel={strings('pro_hub.details.go_to_money')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.MONEY_EARNINGS}
    />
  );
};

export const CardEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const handlePress = useCallback(() => {
    // Card is inside Home, so name Home first. Same as the Get card button.
    navigation.navigate(Routes.ONBOARDING.HOME_NAV, {
      screen: Routes.CARD.ROOT,
    });
  }, [navigation]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.card_earnings')}
      ctaLabel={strings('pro_hub.details.go_to_card')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.CARD_EARNINGS}
    />
  );
};

export const SwapsEarnings = () => {
  const { goToSwaps } = useSwapBridgeNavigation({
    location: SwapBridgeNavigationLocation.MainView,
    sourcePage: 'ProHub',
    skipActionButtonClickTracking: true,
  });

  return (
    <EarningsScreen
      title={strings('pro_hub.details.swaps_earnings')}
      ctaLabel={strings('pro_hub.details.go_to_swaps')}
      onCtaPress={goToSwaps}
      testID={ProHubDetailTestIds.SWAPS_EARNINGS}
    />
  );
};

export const PredictEarnings = () => {
  const { openPredict } = usePredictEntryActions();
  const handlePress = useCallback(() => {
    openPredict({
      type: 'home',
      entryPoint: PredictEventValues.ENTRY_POINT.HOMESCREEN_PILL,
    });
  }, [openPredict]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.predict_earnings')}
      ctaLabel={strings('pro_hub.details.go_to_predict')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PREDICT_EARNINGS}
    />
  );
};

export const PerpsEarnings = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const handlePress = useCallback(() => {
    navigation.navigate(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_LIST,
    });
  }, [navigation]);

  return (
    <EarningsScreen
      title={strings('pro_hub.details.perps_earnings')}
      ctaLabel={strings('pro_hub.details.go_to_perps')}
      onCtaPress={handlePress}
      testID={ProHubDetailTestIds.PERPS_EARNINGS}
    />
  );
};
