import { act, renderHook } from '@testing-library/react-native';
import { CandlePeriod, PERPS_CONSTANTS } from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import { setPerpsChartPreferredCandlePeriod } from '../../../../actions/settings';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import {
  getPerpsChartAnalyticsProperties,
  PERPS_CONFIGURED_CHART_LIBRARY,
} from '../utils/chartAnalytics';
import { usePerpsChartInteractions } from './usePerpsChartInteractions';

const mockDispatch = jest.fn();
const mockTrack = jest.fn();
const mockLoggerError = jest.fn();

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
}));

jest.mock('./usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

const renderInteractions = () =>
  renderHook(
    ({ resetKey }: { resetKey: string }) =>
      usePerpsChartInteractions({
        asset: 'BTC',
        resetKey,
        chartErrorMessage: 'Chart failed',
      }),
    { initialProps: { resetKey: 'BTC|1' } },
  );

describe('usePerpsChartInteractions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('persists a selected candle period', () => {
    const { result } = renderInteractions();

    act(() => {
      result.current.handleCandlePeriodChange(CandlePeriod.OneHour);
    });

    expect(mockDispatch).toHaveBeenCalledWith(
      setPerpsChartPreferredCandlePeriod(CandlePeriod.OneHour),
    );
  });

  it('tracks a selected candle period', () => {
    const { result } = renderInteractions();

    act(() => {
      result.current.handleCandlePeriodChange(CandlePeriod.OneHour);
    });

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.CANDLE_PERIOD_CHANGED,
        [PERPS_EVENT_PROPERTY.CANDLE_PERIOD]: CandlePeriod.OneHour,
      }),
    );
  });

  it('logs a chart error', () => {
    const { result } = renderInteractions();

    act(() => {
      result.current.handleChartError('WebView failed');
    });

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'WebView failed' }),
      { tags: { feature: PERPS_CONSTANTS.FeatureName } },
    );
  });

  it('tracks a chart error', () => {
    const { result } = renderInteractions();

    act(() => {
      result.current.handleChartError('WebView failed');
    });

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_ERROR,
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: 'WebView failed',
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
      }),
    );
  });

  it('starts on the configured chart library', () => {
    const { result } = renderInteractions();

    expect(result.current.effectiveChartLibrary).toBe(
      PERPS_CONFIGURED_CHART_LIBRARY,
    );
    expect(result.current.chartAnalyticsProperties).toEqual(
      getPerpsChartAnalyticsProperties(PERPS_CONFIGURED_CHART_LIBRARY),
    );
  });

  it('falls back to the Lightweight chart after a chart error', () => {
    const { result } = renderInteractions();

    act(() => {
      result.current.handleChartError('WebView failed');
    });

    expect(result.current.effectiveChartLibrary).toBe(
      PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
    );
    expect(result.current.chartAnalyticsProperties).toEqual(
      getPerpsChartAnalyticsProperties(
        PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
      ),
    );
  });

  it('returns to the configured chart library when the reset key changes', () => {
    const { result, rerender } = renderInteractions();
    act(() => {
      result.current.handleChartError('WebView failed');
    });

    rerender({ resetKey: 'ETH|1' });

    expect(result.current.effectiveChartLibrary).toBe(
      PERPS_CONFIGURED_CHART_LIBRARY,
    );
  });

  it('returns to the configured chart library on resetChartLibrary', () => {
    const { result } = renderInteractions();
    act(() => {
      result.current.handleChartError('WebView failed');
    });

    act(() => {
      result.current.resetChartLibrary();
    });

    expect(result.current.effectiveChartLibrary).toBe(
      PERPS_CONFIGURED_CHART_LIBRARY,
    );
  });
});
