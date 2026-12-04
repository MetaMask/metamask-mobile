import { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller/constants';
import { useABTest } from '../../../../hooks/useABTest';
import {
  setPerpsChartIndicators,
  setPerpsChartShowFills,
} from '../../../../actions/settings';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { createMAPickerNavDetails } from '../../Charts/AdvancedChart/MAPickerSheet';
import {
  getMALabel,
  applyMASelection,
  isMovingAverage,
} from '../../Charts/AdvancedChart/indicatorRegistry';
import type { IndicatorType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import {
  PERPS_CHART_INDICATORS_AB_TEST_EXPOSURE_OPTIONS,
  PERPS_CHART_INDICATORS_AB_TEST_KEY,
  PERPS_CHART_INDICATORS_VARIANTS,
} from '../abTestConfig';
import { selectPerpsAdvancedChartEnabledFlag } from '../selectors/featureFlags';
import {
  selectPerpsChartIndicators,
  selectPerpsChartShowFills,
} from '../selectors/chartPreferences';
import { usePerpsEventTracking } from './usePerpsEventTracking';

const EMPTY_INDICATORS: IndicatorType[] = [];
const VOLUME = 'Volume';
const FILLS = 'Fills';

// Fills (the B/S pills) is toggled from the same bar, so analytics lists it
// among the active indicators while it is on.
const withFills = (active: string[], showFills: boolean): string[] =>
  showFills ? [...active, FILLS] : active;

/**
 * Perps chart indicators A/B test (TAT-4876). In control, returns no
 * indicators and keeps volume visible so the chart is unchanged. In
 * treatment, the saved indicator set drives the chart and indicator bar.
 */
export const usePerpsChartIndicators = (asset?: string) => {
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const { track } = usePerpsEventTracking();
  const isAdvancedChartEnabled = useSelector(
    selectPerpsAdvancedChartEnabledFlag,
  );
  const saved = useSelector(selectPerpsChartIndicators);
  const showFills = useSelector(selectPerpsChartShowFills);

  const { variant } = useABTest(
    PERPS_CHART_INDICATORS_AB_TEST_KEY,
    PERPS_CHART_INDICATORS_VARIANTS,
    {
      ...PERPS_CHART_INDICATORS_AB_TEST_EXPOSURE_OPTIONS,
      trackExposure: isAdvancedChartEnabled,
    },
  );
  const isEnabled = isAdvancedChartEnabled && variant.showIndicators;

  const activeIndicators = useMemo(
    () => new Set(isEnabled ? saved : [VOLUME]),
    [isEnabled, saved],
  );
  const chartIndicators = useMemo(
    () =>
      isEnabled ? saved.filter((name) => name !== VOLUME) : EMPTY_INDICATORS,
    [isEnabled, saved],
  );
  const showVolume = !isEnabled || saved.includes(VOLUME);
  const maLabel = useMemo(
    () => getMALabel(activeIndicators),
    [activeIndicators],
  );

  // Event properties mirror the token details indicator metrics
  // (metamask-chart-indicator-props in segment-schema).
  const trackIndicator = useCallback(
    (properties: Record<string, unknown>) =>
      track(MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED, {
        [PERPS_EVENT_PROPERTY.ASSET]: asset ?? '',
        ...properties,
      }),
    [track, asset],
  );

  const trackToggled = useCallback(
    (name: string, isOn: boolean, active: string[]) =>
      trackIndicator({
        interaction_type: 'indicator_toggled',
        indicator_type: name,
        indicator_action: isOn ? 'on' : 'off',
        indicators_active: active,
      }),
    [trackIndicator],
  );

  const toggleIndicator = useCallback(
    (name: string) => {
      const isOn = !saved.includes(name);
      const next = isOn ? [...saved, name] : saved.filter((n) => n !== name);
      dispatch(setPerpsChartIndicators(next));
      trackToggled(name, isOn, withFills(next, showFills));
    },
    [saved, showFills, dispatch, trackToggled],
  );

  const toggleFills = useCallback(() => {
    const isOn = !showFills;
    dispatch(setPerpsChartShowFills(isOn));
    trackToggled(FILLS, isOn, withFills(saved, isOn));
  }, [dispatch, showFills, saved, trackToggled]);

  const selectedMAs = useMemo(() => saved.filter(isMovingAverage), [saved]);

  const setMAs = useCallback(
    (selected: string[]) => {
      const { next, added, removed } = applyMASelection(saved, selected);
      if (added.length === 0 && removed.length === 0) {
        return;
      }
      dispatch(setPerpsChartIndicators(next));
      const active = withFills(next, showFills);
      added.forEach((ma) => trackToggled(ma, true, active));
      removed.forEach((ma) => trackToggled(ma, false, active));
    },
    [saved, showFills, dispatch, trackToggled],
  );

  const trackMAPickerOpened = useCallback(
    () =>
      trackIndicator({
        interaction_type: 'indicator_selector_opened',
        selector_type: 'moving_averages',
        indicators_active: withFills(saved, showFills),
      }),
    [trackIndicator, saved, showFills],
  );

  const openMAPicker = useCallback(() => {
    navigateWithDetails(
      navigation,
      createMAPickerNavDetails({ selectedMAs, onDone: setMAs }),
    );
  }, [navigation, selectedMAs, setMAs]);

  return {
    isEnabled,
    activeIndicators,
    chartIndicators,
    showVolume,
    maLabel,
    toggleIndicator,
    showFills,
    toggleFills,
    openMAPicker,
    selectedMAs,
    setMAs,
    trackMAPickerOpened,
  };
};
