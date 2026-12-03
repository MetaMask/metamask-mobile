import { renderHook } from '@testing-library/react-native';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../../util/test/analyticsMock';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import type { CandleAvatarMarkerLookup } from '../mapFollowingPositionsToCandleAvatarMarkers';
import {
  useChartSocialMarkersViewed,
  type UseChartSocialMarkersViewedOptions,
} from './useChartSocialMarkersViewed';

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

const markers = [
  { id: 'm1', time: 100, rank: 0, intent: 'enter' },
  { id: 'm2', time: 200, rank: 1, intent: 'exit' },
  { id: 'm3', time: 900, rank: 0, intent: 'enter' },
] as AvatarMarker[];

const entry = (id: string, profileId: string, direction: 'buy' | 'sell') => ({
  id,
  actor: { profileId, address: `0x${profileId}`, name: profileId },
  trade: { direction },
  position: {},
});

const byId = {
  m1: entry('m1', 'alice', 'buy'),
  m2: entry('m2', 'bob', 'sell'),
  m3: entry('m3', 'alice', 'buy'),
} as unknown as CandleAvatarMarkerLookup;

const baseOptions: UseChartSocialMarkersViewedOptions = {
  markers,
  totalMarkerCount: 3,
  hasLoadedMarkers: true,
  byId,
  isReady: true,
  timeWindow: { fromMs: 50, toMs: 500 },
  context: { chart_type: 'line', chart_timeframe: '1D' },
};

describe('useChartSocialMarkersViewed', () => {
  const mockTrackEvent = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  const viewedProperties = () =>
    mockTrackEvent.mock.calls
      .map(([event]) => event)
      .filter(
        ({ name }) =>
          name === MetaMetricsEvents.CHART_SOCIAL_MARKERS_VIEWED.category,
      )
      .map(({ properties }) => properties);

  it('tracks the markers inside the window with the chart context', () => {
    renderHook(() => useChartSocialMarkersViewed(baseOptions));

    expect(viewedProperties()).toEqual([
      {
        chart_type: 'line',
        chart_timeframe: '1D',
        marker_count: 2,
        trader_count: 2,
        buy_count: 1,
        sell_count: 1,
        total_marker_count: 3,
      },
    ]);
  });

  it('waits until the chart is ready', () => {
    const { rerender } = renderHook(
      (options: UseChartSocialMarkersViewedOptions) =>
        useChartSocialMarkersViewed(options),
      { initialProps: { ...baseOptions, isReady: false } },
    );
    expect(viewedProperties()).toEqual([]);

    rerender(baseOptions);

    expect(viewedProperties()).toHaveLength(1);
  });

  it('tracks zero in-window markers when every trade is outside the window', () => {
    renderHook(() =>
      useChartSocialMarkersViewed({
        ...baseOptions,
        timeWindow: { fromMs: 1000 },
      }),
    );

    expect(viewedProperties()).toEqual([
      expect.objectContaining({ marker_count: 0, total_marker_count: 3 }),
    ]);
  });

  it('tracks zero markers when the API returned no trades', () => {
    renderHook(() =>
      useChartSocialMarkersViewed({
        ...baseOptions,
        markers: [],
        totalMarkerCount: 0,
      }),
    );

    expect(viewedProperties()).toEqual([
      expect.objectContaining({ marker_count: 0, total_marker_count: 0 }),
    ]);
  });

  it('does not track when the markers never loaded', () => {
    renderHook(() =>
      useChartSocialMarkersViewed({
        ...baseOptions,
        hasLoadedMarkers: false,
      }),
    );

    expect(viewedProperties()).toEqual([]);
  });

  it('checks each chart type and timeframe once', () => {
    const { rerender } = renderHook(
      (options: UseChartSocialMarkersViewedOptions) =>
        useChartSocialMarkersViewed(options),
      { initialProps: baseOptions },
    );

    rerender({
      ...baseOptions,
      context: { chart_type: 'line', chart_timeframe: '1W' },
    });
    rerender(baseOptions);
    rerender({
      ...baseOptions,
      context: { chart_type: 'candlestick', chart_granularity: '1h' },
    });

    expect(
      viewedProperties().map(
        ({ chart_type: type, chart_timeframe: tf, chart_granularity: g }) =>
          `${type}|${tf ?? g}`,
      ),
    ).toEqual(['line|1D', 'line|1W', 'candlestick|1h']);
  });

  it('does not re-check a timeframe whose first check found no markers', () => {
    const { rerender } = renderHook(
      (options: UseChartSocialMarkersViewedOptions) =>
        useChartSocialMarkersViewed(options),
      {
        initialProps: {
          ...baseOptions,
          markers: [] as readonly AvatarMarker[],
          totalMarkerCount: 0,
        },
      },
    );

    rerender(baseOptions);

    expect(viewedProperties()).toEqual([
      expect.objectContaining({ marker_count: 0, total_marker_count: 0 }),
    ]);
  });
});
