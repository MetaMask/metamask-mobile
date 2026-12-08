import { useCallback, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { useReducedMotion } from 'react-native-reanimated';
import { setTokenOverviewChartHeightRatio } from '../../../../../actions/user';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { getTokenOverviewChartHeight } from '../tokenOverviewChart.constants';
import {
  type ChartHeightResizeMode,
  resolveChartHeightResizeMode,
} from './chartHeightResizeMode';
import { useChartSettings } from './ChartSettingsContext';

/**
 * Slider handlers for the Chart height setting. The resize mode is resolved
 * once per drag (at finger down), so it can't change mid-drag.
 *
 * @returns `onDragStart`, `onValueChange` and `onDragEnd` for the slider.
 */
export const useChartHeightDrag = () => {
  const settings = useChartSettings();
  const dispatch = useDispatch();
  const reduceMotion = useReducedMotion();
  const dragModeRef = useRef<ChartHeightResizeMode | null>(null);

  const onDragStart = useCallback(() => {
    if (!settings) return;
    const mode = resolveChartHeightResizeMode({
      hardwareTier: getHardwareTier(),
      reduceMotion,
    });
    dragModeRef.current = mode;
    if (mode === 'outline') {
      settings.outlineHeight.value = settings.chartHeight.value;
      settings.outlineOpacity.value = 1;
    }
  }, [reduceMotion, settings]);

  const onValueChange = useCallback(
    (ratio: number) => {
      if (!settings || dragModeRef.current === null) return;
      const height = getTokenOverviewChartHeight(ratio);
      if (dragModeRef.current === 'live') {
        settings.chartHeight.value = height;
      } else {
        settings.outlineHeight.value = height;
      }
    },
    [settings],
  );

  /** Applies and saves the final height. Also used for screen reader steps. */
  const onDragEnd = useCallback(
    (ratio: number) => {
      dragModeRef.current = null;
      if (!settings) return;
      settings.chartHeight.value = getTokenOverviewChartHeight(ratio);
      settings.outlineOpacity.value = 0;
      dispatch(setTokenOverviewChartHeightRatio(ratio));
    },
    [dispatch, settings],
  );

  return { onDragStart, onValueChange, onDragEnd };
};
