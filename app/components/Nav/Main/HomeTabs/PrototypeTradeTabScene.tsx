import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSelector } from 'react-redux';

// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { BridgeScreenStack } from '../../../UI/Bridge/routes';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { PerpsScreenStack, selectPerpsEnabledFlag } from '../../../UI/Perps';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import {
  PredictRoot,
  selectPredictAvailability,
} from '../../../UI/PredictNext';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { selectCollectiblesEnabled } from '../../../../features/Collectibles/selectors/featureFlags';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { CollectiblesLayout } from '../../../../features/Collectibles/routes/CollectiblesLayout';
import PrototypeTradePillNav, {
  type TradeSurfaceKey,
} from './PrototypeTradePillNav';
import {
  resetTradeScrollOffset,
  useTradeScrollOffset,
} from './tradeScrollOffset';

const styles = StyleSheet.create({
  container: { flex: 1 },
  surface: { ...StyleSheet.absoluteFill },
});

const SURFACE_COMPONENTS: Record<TradeSurfaceKey, React.ComponentType> = {
  crypto: BridgeScreenStack,
  perps: PerpsScreenStack,
  predictions: PredictRoot,
  collectibles: CollectiblesLayout,
};

const ALL_SURFACES = Object.keys(SURFACE_COMPONENTS) as TradeSurfaceKey[];

/**
 * TMCU-1969 prototype: the Trade tab's scene. A multi-surface trade view —
 * Crypto (Swaps), Perps, Predictions and Collectibles — switched by the
 * floating pill nav. Only the active surface is mounted: each surface renders
 * its own native-stack navigator, and keeping 2+ mounted under the same Trade
 * tab screen makes them share one parent container, which trips React
 * Navigation's EnsureSingleNavigator ("Another navigator is already
 * registered"). Rendering one at a time avoids the collision.
 */
const PrototypeTradeTabScene = (): React.JSX.Element => {
  const [activeTab, setActiveTab] = useState<TradeSurfaceKey>('crypto');
  const tradeScrollOffset = useTradeScrollOffset();

  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const isPredictEnabled = useSelector(selectPredictAvailability);
  const isCollectiblesEnabled = useSelector(selectCollectiblesEnabled);

  const hiddenTabs = useMemo(() => {
    const hidden: TradeSurfaceKey[] = [];
    if (!isPerpsEnabled) {
      hidden.push('perps');
    }
    if (!isPredictEnabled) {
      hidden.push('predictions');
    }
    if (!isCollectiblesEnabled) {
      hidden.push('collectibles');
    }
    return hidden;
  }, [isCollectiblesEnabled, isPerpsEnabled, isPredictEnabled]);

  const onSelectTab = useCallback((key: TradeSurfaceKey) => {
    setActiveTab(key);
  }, []);

  // A flag flipping off under the selected pill leaves no surface visible, so
  // fall back to the first surface that is still enabled.
  const visibleActiveTab = hiddenTabs.includes(activeTab)
    ? (ALL_SURFACES.find((key) => !hiddenTabs.includes(key)) ?? 'crypto')
    : activeTab;

  const Surface = SURFACE_COMPONENTS[visibleActiveTab];

  // Switching surfaces (or leaving the Trade tab) always reveals the pill nav
  // at the top of the new surface.
  useEffect(() => {
    resetTradeScrollOffset();
    return (): void => resetTradeScrollOffset();
  }, [visibleActiveTab]);

  return (
    <View style={styles.container}>
      <View style={styles.surface}>
        <Surface />
      </View>
      <PrototypeTradePillNav
        activeTab={visibleActiveTab}
        onSelectTab={onSelectTab}
        hiddenTabs={hiddenTabs}
        scrollY={tradeScrollOffset}
      />
    </View>
  );
};

export default PrototypeTradeTabScene;
