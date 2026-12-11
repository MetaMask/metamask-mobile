import React, {
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { View } from 'react-native';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { selectTokenOverviewChartHeightRatio } from '../../../../../reducers/user/selectors';
import { getTokenOverviewChartHeight } from '../tokenOverviewChart.constants';

export interface ChartSettingsContextValue {
  /** Saved chart height, as a fraction of the screen height. */
  heightRatio: number;
  /** Chart container height in pixels (UI thread; follows live drags). */
  chartHeight: SharedValue<number>;
  /** Outline preview height in pixels (`outline` resize mode). */
  outlineHeight: SharedValue<number>;
  /** 1 while an `outline` drag is in progress, else 0. */
  outlineOpacity: SharedValue<number>;
  isSheetOpen: boolean;
  openSheet: () => void;
  closeSheet: () => void;
}

const ChartSettingsContext = createContext<ChartSettingsContextValue | null>(
  null,
);

/**
 * Kept apart from {@link ChartSettingsContext} (stable value) so the sticky
 * footer does not re-render when the sheet opens or the height changes.
 */
const FooterButtonsRefContext = createContext<RefObject<View | null> | null>(
  null,
);

/**
 * Shares Chart settings state between the chart, the settings sheet and the
 * sticky footer of the Token Details screen.
 */
export const ChartSettingsProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const heightRatio = useSelector(selectTokenOverviewChartHeightRatio);
  const heightPx = getTokenOverviewChartHeight(heightRatio);
  const chartHeight = useSharedValue(heightPx);
  const outlineHeight = useSharedValue(heightPx);
  const outlineOpacity = useSharedValue(0);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const footerButtonsRef = useRef<View | null>(null);

  // Keeps the container in sync when the saved ratio changes.
  useEffect(() => {
    chartHeight.value = heightPx;
  }, [chartHeight, heightPx]);

  const openSheet = useCallback(() => setIsSheetOpen(true), []);
  const closeSheet = useCallback(() => setIsSheetOpen(false), []);

  const value = useMemo(
    () => ({
      heightRatio,
      chartHeight,
      outlineHeight,
      outlineOpacity,
      isSheetOpen,
      openSheet,
      closeSheet,
    }),
    [
      heightRatio,
      chartHeight,
      outlineHeight,
      outlineOpacity,
      isSheetOpen,
      openSheet,
      closeSheet,
    ],
  );

  return (
    <FooterButtonsRefContext.Provider value={footerButtonsRef}>
      <ChartSettingsContext.Provider value={value}>
        {children}
      </ChartSettingsContext.Provider>
    </FooterButtonsRefContext.Provider>
  );
};

/**
 * Chart settings state, or `null` outside {@link ChartSettingsProvider}
 * (the chart then keeps its default, static height).
 */
export const useChartSettings = () => useContext(ChartSettingsContext);

/**
 * Ref for the sticky footer's button row. The settings sheet ends just above
 * it. `undefined` outside {@link ChartSettingsProvider}.
 */
export const useChartSettingsFooterRef = () =>
  useContext(FooterButtonsRefContext) ?? undefined;
