import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Portal, PortalProvider } from 'react-native-teleport';
import { perpsChartPortalStore } from './perpsChartPortalStore';
import {
  PerpsPersistentChartContext,
  useIsPersistentChartAllowed,
} from './usePerpsPersistentChart';

const PARKED_STYLE = {
  position: 'absolute',
  top: 0,
  left: 0,
  // On screen but invisible: an off-screen WebView can get throttled.
  opacity: 0,
} as const;

/**
 * Owns the one long-lived market chart. While no screen claims it, the chart is
 * parked here, invisible; once a screen names a `PortalHost`, the native view is
 * moved into that host.
 */
const PersistentChart = () => {
  const { chart, hostName, width, height, extraHeight } = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    perpsChartPortalStore.get,
  );
  const totalHeight = height + extraHeight;

  // The WebView is released with the Perps stack; never keep it for the next
  // visit, which would start from another session's chart.
  useEffect(() => () => perpsChartPortalStore.reset(), []);

  if (!chart) {
    return null;
  }

  return (
    // Invisible views still take touches on Android. Once a screen claims the
    // chart it leaves this view, so these props only apply while it is parked.
    <View
      testID="perps-parked-chart"
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[PARKED_STYLE, { width, height: totalHeight }]}
    >
      <Portal
        hostName={hostName ?? undefined}
        style={{ width, height: totalHeight }}
      >
        {chart}
      </Portal>
    </View>
  );
};

interface PerpsChartPortalContainerProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Container for the Perps screen stack. Renders a plain `View` unless the
 * persistent chart is enabled, in which case it also provides the portal
 * context and hosts the chart.
 */
const PerpsChartPortalContainer = ({
  style,
  children,
}: PerpsChartPortalContainerProps) => {
  const isAllowed = useIsPersistentChartAllowed();
  // Decided once per Perps stack: switching trees later would remount every screen.
  const [isPersistentChart] = useState(isAllowed);

  return (
    <PerpsPersistentChartContext.Provider value={isPersistentChart}>
      {isPersistentChart ? (
        <PortalProvider>
          <View style={style}>
            {children}
            <PersistentChart />
          </View>
        </PortalProvider>
      ) : (
        <View style={style}>{children}</View>
      )}
    </PerpsPersistentChartContext.Provider>
  );
};

export default PerpsChartPortalContainer;
