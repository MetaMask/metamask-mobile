import React, { useEffect, useId, useSyncExternalStore } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { PortalHost } from 'react-native-teleport';
import { perpsChartPortalStore } from './perpsChartPortalStore';

interface PerpsChartSlotProps {
  /** Chart for this screen; null until the market context is ready. */
  chart: React.ReactElement | null;
  height: number;
  /** True once the chart has resolved data for this screen's market. */
  isReady: boolean;
  /** Shown while the chart is not shown here yet. */
  placeholder: React.ReactNode;
  testID?: string;
}

const HOST_STYLE = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
} as const;

/**
 * Reserves the chart's space in a screen and, once the chart is ready for this
 * screen's market, moves the persistent chart into it.
 */
const PerpsChartSlot = ({
  chart,
  height,
  isReady,
  placeholder,
  testID,
}: PerpsChartSlotProps) => {
  const hostName = `perps-chart-slot-${useId()}`;
  const isFocused = useIsFocused();
  const hasElement = chart !== null;
  const extraHeight = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    () => perpsChartPortalStore.get().extraHeight,
  );
  const isClaimed = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    () => perpsChartPortalStore.get().hostName === hostName,
  );

  // Only the focused screen drives the chart, so a screen stacked on top wins.
  // While another screen still shows it, park it until this one is ready, so
  // that screen does not redraw with this market's candles.
  useEffect(() => {
    if (chart && isFocused) {
      const { hostName: shownIn } = perpsChartPortalStore.get();
      const isShownElsewhere = shownIn !== null && shownIn !== hostName;
      perpsChartPortalStore.set({
        chart,
        height,
        ...(isShownElsewhere && !isReady ? { hostName: null } : {}),
      });
    }
  });

  useEffect(() => {
    if (isFocused && hasElement && isReady) {
      perpsChartPortalStore.set({ hostName });
    }
  }, [isFocused, hasElement, isReady, hostName]);

  // Hand the chart back to the parking spot; it stays mounted there.
  useEffect(
    () => () => {
      if (perpsChartPortalStore.get().hostName === hostName) {
        perpsChartPortalStore.set({ hostName: null });
      }
    },
    [hostName],
  );

  const handleLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width } = nativeEvent.layout;
    if (width > 0 && width !== perpsChartPortalStore.get().width) {
      perpsChartPortalStore.set({ width });
    }
  };

  return (
    <View
      testID={testID}
      style={{ height: height + extraHeight }}
      onLayout={handleLayout}
    >
      {isClaimed ? null : placeholder}
      <PortalHost name={hostName} style={HOST_STYLE} />
    </View>
  );
};

export default PerpsChartSlot;
