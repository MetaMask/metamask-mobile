import type { Theme } from '@metamask/design-tokens';
import { StyleSheet, ViewStyle } from 'react-native';

const styleSheet = (params: { theme: Theme }) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'column',
      alignItems: 'flex-start',
    } as ViewStyle,
    assetWrapper: {
      flexDirection: 'row',
      justifyContent: 'flex-start',
    },
    stockBadge: {
      marginLeft: 8,
    },
    chartContainer: {
      width: '100%',
      alignSelf: 'stretch',
    } as ViewStyle,
    edgeOverlay: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      width: 15,
      zIndex: 10,
    } as ViewStyle,
    /** Container for IntervalBar above chart - exactly 16px spacing to chart */
    intervalBarContainer: {
      width: '100%',
      alignSelf: 'stretch',
      paddingTop: 8,
      paddingBottom: 8,
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: 10,
    } as ViewStyle,
    /** Under flex-start parent, stretch so inner space-between uses full screen width */
    timeRangeSelectorWrap: {
      width: '100%',
      alignSelf: 'stretch',
    } as ViewStyle,
    /** Used to keep WebView mounted but invisible when line chart is shown */
    hiddenChartContainer: {
      position: 'absolute',
      opacity: 0,
      pointerEvents: 'none',
    } as ViewStyle,
    /** Spacer matching IndicatorBar / Skeleton height so mode switches don't shift buttons */
    indicatorBarSpacer: {
      height: 37,
    } as ViewStyle,
  });

export default styleSheet;
