import { useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  PERPS_EVENT_PROPERTY,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { PerpsLeverageExchangePromptConfig } from '../components/PerpsLeverageExchangePrompt';
import { PERPS_TRADE_ON_INTERACTION } from '../constants/perpsAnalytics';
import { isMarketDataForProvider } from '../utils/marketUtils';
import { useLeverageExchangePromptDismissal } from './useLeverageExchangePromptDismissal';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import { usePerpsMarketData } from './usePerpsMarketData';
import { usePerpsOtherVenueMarket } from './usePerpsOtherVenueMarket';
import { usePerpsProvider } from './usePerpsProvider';

export interface UsePerpsLeverageExchangePromptParams {
  asset: string;
  providerId: PerpsProviderType | undefined;
  enabled: boolean;
}

export function usePerpsLeverageExchangePrompt({
  asset,
  providerId,
  enabled,
}: UsePerpsLeverageExchangePromptParams):
  | PerpsLeverageExchangePromptConfig
  | undefined {
  const navigation = useNavigation<AppNavigationProp>();
  const { track } = usePerpsEventTracking();
  const { isMultiProviderEnabled } = usePerpsProvider();
  const isActive = enabled && isMultiProviderEnabled && Boolean(providerId);

  const { marketKey, otherVenueMarket } = usePerpsOtherVenueMarket({
    market: isActive && providerId ? { symbol: asset, providerId } : undefined,
  });
  const otherProviderId =
    otherVenueMarket?.symbol === asset
      ? otherVenueMarket.providerId
      : undefined;

  const { marketData: fetchedOtherMarketData } = usePerpsMarketData({
    asset: otherProviderId ? asset : '',
    providerId: otherProviderId,
  });
  const otherMarketData =
    otherProviderId &&
    isMarketDataForProvider(fetchedOtherMarketData, otherProviderId)
      ? fetchedOtherMarketData
      : undefined;
  const otherMaxLeverage = otherMarketData?.maxLeverage;
  const otherSzDecimals = otherMarketData?.szDecimals;

  const { isDismissed, dismiss } = useLeverageExchangePromptDismissal(
    otherProviderId ? marketKey : undefined,
  );

  const onSwitch = useCallback(() => {
    if (!otherProviderId) return;
    navigation.setParams({
      providerId: otherProviderId,
      defaultMaxLeverage: otherMaxLeverage,
      defaultSzDecimals: otherSzDecimals,
    });
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_TRADE_ON_INTERACTION.VENUE_CHANGED,
      [PERPS_EVENT_PROPERTY.PROVIDER]: otherProviderId,
      [PERPS_EVENT_PROPERTY.ASSET]: asset,
    });
  }, [
    asset,
    navigation,
    otherMaxLeverage,
    otherProviderId,
    otherSzDecimals,
    track,
  ]);

  return useMemo(
    () =>
      otherProviderId && otherMaxLeverage && !isDismissed
        ? {
            otherProviderId,
            otherMaxLeverage,
            onSwitch,
            onDismiss: dismiss,
          }
        : undefined,
    [dismiss, isDismissed, onSwitch, otherMaxLeverage, otherProviderId],
  );
}
