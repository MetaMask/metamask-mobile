import { useCallback } from 'react';
import { useNavigation, NavigationProp } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  PERPS_EVENT_VALUE,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import type { RelatedAsset } from '@metamask/ai-controllers';
import { selectPerpsEnabledFlag } from '../../../UI/Perps/selectors/featureFlags';
import type { PerpsNavigationParamList } from '../../../UI/Perps/types/navigation';
import Routes from '../../../../constants/navigation/Routes';

interface UseTradeNavigationResult {
  /** Navigate to the Perps market details view. No-op when `canTrade` is false. */
  handleTrade: () => void;
  /** True when Perps is enabled and the asset has an `hlPerpsMarket` entry. */
  canTrade: boolean;
}

/**
 * Provides a stable `handleTrade` callback and a `canTrade` flag for an asset.
 * `handleTrade` is always a valid function — it is a no-op when the asset has
 * no `hlPerpsMarket` entry or Perps is disabled. Use `canTrade` to decide whether to show a Trade
 * button at all.
 */
const useTradeNavigation = (asset: RelatedAsset): UseTradeNavigationResult => {
  const navigation = useNavigation<NavigationProp<PerpsNavigationParamList>>();
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const hlPerpsMarket = isPerpsEnabled ? asset.hlPerpsMarket?.[0] : undefined;

  const handleTrade = useCallback(() => {
    if (!hlPerpsMarket) return;
    navigation.navigate(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: {
          symbol: hlPerpsMarket,
          name: asset.name || asset.symbol,
        } as PerpsMarketData,
        source: PERPS_EVENT_VALUE.SOURCE.HOME_SECTION,
      },
    });
  }, [navigation, hlPerpsMarket, asset.name, asset.symbol]);

  return { handleTrade, canTrade: Boolean(hlPerpsMarket) };
};

export default useTradeNavigation;
