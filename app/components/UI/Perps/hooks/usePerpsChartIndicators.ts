import { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller/constants';
import { useABTest } from '../../../../hooks/useABTest';
import { setPerpsChartIndicators } from '../../../../actions/settings';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { createMAPickerNavDetails } from '../../Charts/AdvancedChart/MAPickerSheet';
import {
  getMALabel,
  isMovingAverage,
} from '../../Charts/AdvancedChart/indicatorRegistry';
import type { IndicatorType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import {
  PERPS_CHART_INDICATORS_AB_TEST_EXPOSURE_OPTIONS,
  PERPS_CHART_INDICATORS_AB_TEST_KEY,
  PERPS_CHART_INDICATORS_VARIANTS,
} from '../abTestConfig';
import { selectPerpsAdvancedChartEnabledFlag } from '../selectors/featureFlags';
import { selectPerpsChartIndicators } from '../selectors/chartPreferences';
import { usePerpsEventTracking } from './usePerpsEventTracking';

const EMPTY_INDICATORS: IndicatorType[] = [];
const VOLUME = 'Volume';

// Not in @metamask/perps-controller constants yet; needs a controller-side
// addition and an analytics schema check for `indicators_active`.
const INDICATOR_INTERACTION_TYPE = {
  TOGGLED: 'indicator_toggled',
  MA_SELECTION_CHANGED: 'ma_selection_changed',
} as const;
const INDICATORS_ACTIVE_PROPERTY = 'indicators_active';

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

  const save = useCallback(
    (next: string[], interactionType: string) => {
      dispatch(setPerpsChartIndicators(next));
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.ASSET]: asset ?? '',
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: interactionType,
        [INDICATORS_ACTIVE_PROPERTY]: next,
      });
    },
    [dispatch, track, asset],
  );

  const toggleIndicator = useCallback(
    (name: string) => {
      save(
        saved.includes(name)
          ? saved.filter((n) => n !== name)
          : [...saved, name],
        INDICATOR_INTERACTION_TYPE.TOGGLED,
      );
    },
    [saved, save],
  );

  const selectedMAs = useMemo(() => saved.filter(isMovingAverage), [saved]);

  const setMAs = useCallback(
    (selected: string[]) =>
      save(
        [...saved.filter((n) => !isMovingAverage(n)), ...selected],
        INDICATOR_INTERACTION_TYPE.MA_SELECTION_CHANGED,
      ),
    [saved, save],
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
    openMAPicker,
    selectedMAs,
    setMAs,
  };
};
