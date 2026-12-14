import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useABTest } from '../../../../hooks/useABTest';
import {
  setPerpsChartIndicators,
  setPerpsChartShowFills,
} from '../../../../actions/settings';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { createMAPickerNavDetails } from '../../Charts/AdvancedChart/MAPickerSheet';
import {
  PERPS_CHART_INDICATORS_AB_TEST_EXPOSURE_OPTIONS,
  PERPS_CHART_INDICATORS_AB_TEST_KEY,
  PERPS_CHART_INDICATORS_VARIANTS,
  PerpsChartIndicatorsVariant,
} from '../abTestConfig';
import { selectPerpsAdvancedChartEnabledFlag } from '../selectors/featureFlags';
import {
  selectPerpsChartIndicators,
  selectPerpsChartShowFills,
} from '../selectors/chartPreferences';
import { usePerpsChartIndicators } from './usePerpsChartIndicators';

const mockDispatch = jest.fn();
const mockTrack = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: () => mockDispatch,
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({}),
}));
jest.mock('../../../../hooks/useABTest', () => ({ useABTest: jest.fn() }));
jest.mock('../../../../util/navigation/navUtils', () => ({
  navigateWithDetails: jest.fn(),
}));
jest.mock('../../Charts/AdvancedChart/MAPickerSheet', () => ({
  createMAPickerNavDetails: jest.fn((params) => ['MAPicker', params]),
}));
jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

const mockUseABTest = jest.mocked(useABTest);
const mockUseSelector = jest.mocked(useSelector);

const setup = ({
  variant = PerpsChartIndicatorsVariant.Treatment,
  advanced = true,
  saved = ['Volume', 'RSI', 'MA20'],
  showFills = true,
}: {
  variant?: PerpsChartIndicatorsVariant;
  advanced?: boolean;
  saved?: string[];
  showFills?: boolean;
} = {}) => {
  mockUseABTest.mockReturnValue({
    variant: PERPS_CHART_INDICATORS_VARIANTS[variant],
    variantName: variant,
    isActive: true,
  });
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPerpsAdvancedChartEnabledFlag) return advanced;
    if (selector === selectPerpsChartIndicators) return saved;
    if (selector === selectPerpsChartShowFills) return showFills;
    return undefined;
  });
  return renderHook(() => usePerpsChartIndicators('BTC'));
};

describe('usePerpsChartIndicators', () => {
  beforeEach(() => jest.clearAllMocks());

  it('enrolls only advanced chart users in the experiment', () => {
    setup({ advanced: false });

    expect(mockUseABTest).toHaveBeenCalledWith(
      PERPS_CHART_INDICATORS_AB_TEST_KEY,
      PERPS_CHART_INDICATORS_VARIANTS,
      {
        ...PERPS_CHART_INDICATORS_AB_TEST_EXPOSURE_OPTIONS,
        trackExposure: false,
      },
    );
  });

  it('returns no indicators and visible volume in control even when some are saved', () => {
    const { result } = setup({ variant: PerpsChartIndicatorsVariant.Control });

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.chartIndicators).toEqual([]);
    expect(result.current.showVolume).toBe(true);
  });

  it('is disabled in treatment when the advanced chart is off', () => {
    const { result } = setup({ advanced: false });

    expect(result.current.isEnabled).toBe(false);
  });

  it('splits Volume out of the chart indicators in treatment', () => {
    const { result } = setup();

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.chartIndicators).toEqual(['RSI', 'MA20']);
    expect(result.current.showVolume).toBe(true);
    expect(result.current.maLabel).toBe('MA20');
  });

  it('hides volume when it is not saved', () => {
    const { result } = setup({ saved: ['RSI'] });

    expect(result.current.showVolume).toBe(false);
  });

  it('saves a toggled indicator and tracks it as on', () => {
    const { result } = setup();

    act(() => result.current.toggleIndicator('MACD'));

    expect(mockDispatch).toHaveBeenCalledWith(
      setPerpsChartIndicators(['Volume', 'RSI', 'MA20', 'MACD']),
    );
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED,
      {
        asset: 'BTC',
        interaction_type: 'indicator_toggled',
        indicator_type: 'MACD',
        indicator_action: 'on',
        indicators_active: ['Volume', 'RSI', 'MA20', 'MACD', 'Fills'],
      },
    );
  });

  it('removes an active indicator when toggled and tracks it as off', () => {
    const { result } = setup();

    act(() => result.current.toggleIndicator('RSI'));

    expect(mockDispatch).toHaveBeenCalledWith(
      setPerpsChartIndicators(['Volume', 'MA20']),
    );
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED,
      expect.objectContaining({
        indicator_type: 'RSI',
        indicator_action: 'off',
        indicators_active: ['Volume', 'MA20', 'Fills'],
      }),
    );
  });

  it('saves Fills off and tracks it without Fills in the active list', () => {
    const { result } = setup({ showFills: true });

    act(() => result.current.toggleFills());

    expect(mockDispatch).toHaveBeenCalledWith(setPerpsChartShowFills(false));
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED,
      {
        asset: 'BTC',
        interaction_type: 'indicator_toggled',
        indicator_type: 'Fills',
        indicator_action: 'off',
        indicators_active: ['Volume', 'RSI', 'MA20'],
      },
    );
  });

  it('saves Fills on and tracks it with Fills in the active list', () => {
    const { result } = setup({ showFills: false });

    act(() => result.current.toggleFills());

    expect(mockDispatch).toHaveBeenCalledWith(setPerpsChartShowFills(true));
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED,
      expect.objectContaining({
        indicator_type: 'Fills',
        indicator_action: 'on',
        indicators_active: ['Volume', 'RSI', 'MA20', 'Fills'],
      }),
    );
  });

  it('replaces only the moving averages when the picker is done', () => {
    const { result } = setup();

    act(() => result.current.openMAPicker());
    const params = jest.mocked(createMAPickerNavDetails).mock.calls[0][0];
    expect(navigateWithDetails).toHaveBeenCalled();
    expect(params?.selectedMAs).toEqual(['MA20']);

    act(() => params?.onDone?.(['MA5', 'MA50']));

    expect(mockDispatch).toHaveBeenCalledWith(
      setPerpsChartIndicators(['Volume', 'RSI', 'MA5', 'MA50']),
    );
  });

  it('tracks one event per changed moving average', () => {
    const { result } = setup();

    act(() => result.current.setMAs(['MA5', 'MA50']));

    const events = mockTrack.mock.calls.map(([, props]) => [
      props.indicator_type,
      props.indicator_action,
    ]);
    expect(events).toEqual([
      ['MA5', 'on'],
      ['MA50', 'on'],
      ['MA20', 'off'],
    ]);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the moving average selection is unchanged', () => {
    const { result } = setup();

    act(() => result.current.setMAs(['MA20']));

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('tracks when the moving average selector is opened', () => {
    const { result } = setup();

    act(() => result.current.trackMAPickerOpened());

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_CHART_INDICATOR_INTERACTED,
      {
        asset: 'BTC',
        interaction_type: 'indicator_selector_opened',
        selector_type: 'moving_averages',
        indicators_active: ['Volume', 'RSI', 'MA20', 'Fills'],
      },
    );
  });
});
