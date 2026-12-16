import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  Box,
  Button,
  FilterButton,
  FilterButtonGroup,
  FilterButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../util/theme';
import { useMarketHistory } from '../../../hooks/useMarketHistory';
import type {
  PredictEntityId,
  PredictGame,
  PredictMarket,
  PredictMarketHistoryPoint,
  PredictMarketHistoryRange,
  PredictOutcome,
  PredictTeam,
  PredictVenueId,
} from '../../../types';
import { getTeamAbbreviation, useGameTeamColors } from '../../../events/game';
import { getAskPricePercent } from '../../../events/shared/formatting';
import {
  appendLiveEndpoint,
  appendLiveQuoteTrail,
  useLiveQuoteTrail,
} from './liveQuoteTrail';
import {
  formatChartValue,
  PREDICT_MARKET_CHART_HEIGHT,
  PredictMarketChart,
  type PredictMarketChartPoint,
  type PredictMarketChartSeries,
} from './PredictMarketChart';
import type { EndpointLabelStyle } from './chartModel';
import { PredictMarketHistoryTestIds } from './PredictMarketHistory.testIds';
import { useTrackEventInteraction } from './eventAnalytics';

// `LIVE` spans minutes, so it is the only range wide enough for the live quote
// trail to read as a line rather than a moving endpoint.
const GAME_HISTORY_RANGES: readonly PredictMarketHistoryRange[] = [
  'LIVE',
  '1D',
  '1W',
  '1M',
  'ALL',
];

// Standard Events have no live trail; their line ends follow the last trade.
const STANDARD_HISTORY_RANGES: readonly PredictMarketHistoryRange[] = [
  '1D',
  '1W',
  '1M',
  'ALL',
];

const getRangeLabel = (range: PredictMarketHistoryRange) =>
  range === 'LIVE' ? strings('predict.history.range_live') : range;

const styles = StyleSheet.create({
  rangeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 12,
    width: '100%',
  },
  rangeGroup: {
    flex: 1,
  },
  rangeGroupContent: {
    flexGrow: 1,
  },
  legendDot: {
    height: 8,
    width: 8,
  },
  rangeFilter: {
    flex: 1,
    height: 34,
    minHeight: 34,
    minWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
});

interface MarketHistorySeries {
  id: string;
  label: string;
  accessibilityLabel?: string;
  color: string;
  points: readonly PredictMarketChartPoint[];
  /** See `ChartSeries.endValue`; `null` shows a dash. */
  endValue?: number | null;
}

const toChartPoints = (
  points: readonly PredictMarketHistoryPoint[],
  field: 'yesPrice' | 'noPrice',
): PredictMarketChartPoint[] =>
  points.map((point) => ({
    time: Date.parse(point.timestamp),
    value: Number(point[field]),
  }));

interface MarketHistoryContentProps {
  ranges: readonly PredictMarketHistoryRange[];
  range: PredictMarketHistoryRange;
  onRangeChange: (range: PredictMarketHistoryRange) => void;
  series: readonly MarketHistorySeries[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  legend?: React.ReactNode;
  endpointLabelStyle?: EndpointLabelStyle;
}

const MarketHistoryContent = ({
  ranges,
  range,
  onRangeChange,
  series,
  isLoading,
  isError,
  onRetry,
  legend,
  endpointLabelStyle,
}: MarketHistoryContentProps) => {
  const trackInteraction = useTrackEventInteraction();
  const chartStateStyle = { height: PREDICT_MARKET_CHART_HEIGHT };
  // PredictMarketChart rebuilds d3 paths when this array's identity changes.
  const chartSeries = useMemo<PredictMarketChartSeries[]>(
    () =>
      series
        .filter((entry) => entry.points.length >= 2)
        .map((entry) => ({
          id: entry.id,
          label: entry.label,
          accessibilityLabel: entry.accessibilityLabel,
          color: entry.color,
          data: entry.points,
          endValue: entry.endValue,
        })),
    [series],
  );
  const hasDrawableSeries = chartSeries.length > 0;

  const renderChartState = () => {
    if (isLoading) {
      return (
        <Box
          accessible
          accessibilityLabel={strings(
            'predict.history.loading_accessibility_label',
          )}
          accessibilityRole="progressbar"
          testID={PredictMarketHistoryTestIds.LOADING}
          style={chartStateStyle}
          className="rounded-2xl bg-muted"
        />
      );
    }

    if (isError) {
      return (
        <Box
          testID={PredictMarketHistoryTestIds.ERROR}
          style={chartStateStyle}
          className="items-center justify-center gap-4 rounded-2xl bg-muted px-6"
        >
          <Text
            accessibilityRole="alert"
            testID={PredictMarketHistoryTestIds.ERROR_MESSAGE}
          >
            {strings('predict.history.unable_to_load')}
          </Text>
          <Button testID={PredictMarketHistoryTestIds.RETRY} onPress={onRetry}>
            {strings('predict.error.retry')}
          </Button>
        </Box>
      );
    }

    if (!hasDrawableSeries) {
      return (
        <Box
          testID={PredictMarketHistoryTestIds.EMPTY}
          style={chartStateStyle}
          className="items-center justify-center rounded-2xl bg-muted px-6"
        >
          <Text
            color={TextColor.TextAlternative}
            testID={PredictMarketHistoryTestIds.EMPTY_MESSAGE}
          >
            {strings('predict.history.unavailable_for_range')}
          </Text>
        </Box>
      );
    }

    return (
      <Box className="-ml-4">
        <PredictMarketChart
          testID={PredictMarketHistoryTestIds.CHART}
          series={chartSeries}
          endpointLabelStyle={endpointLabelStyle}
        />
      </Box>
    );
  };

  return (
    <Box className="gap-4" testID={PredictMarketHistoryTestIds.VIEW}>
      {legend}
      {renderChartState()}

      <Box style={styles.rangeRow}>
        <FilterButtonGroup
          value={range}
          onChange={(value) => {
            if (value !== range) {
              trackInteraction('chart_range_changed', {
                interaction_value: value,
              });
            }
            onRangeChange(value as PredictMarketHistoryRange);
          }}
          variant={FilterButtonVariant.Secondary}
          style={styles.rangeGroup}
          contentContainerStyle={styles.rangeGroupContent}
          testID={PredictMarketHistoryTestIds.RANGES}
        >
          {ranges.map((option) => (
            <FilterButton
              key={option}
              value={option}
              accessibilityRole="tab"
              accessibilityState={{ selected: range === option }}
              style={styles.rangeFilter}
              testID={PredictMarketHistoryTestIds.range(option)}
            >
              {getRangeLabel(option)}
            </FilterButton>
          ))}
        </FilterButtonGroup>
      </Box>
    </Box>
  );
};

interface PredictMarketHistoryProps {
  venueId: PredictVenueId;
  market: PredictMarket;
  /** Standard Events drop `LIVE`, and their line ends follow the last trade. */
  isStandardEvent?: boolean;
}

export const PredictMarketHistory = ({
  venueId,
  market,
  isStandardEvent = false,
}: PredictMarketHistoryProps) => {
  const { colors } = useTheme();
  const [range, setRange] = useState<PredictMarketHistoryRange>('ALL');
  const historyQuery = useMarketHistory(venueId, market.id, range);
  const yesOutcome = market.outcomes.find((outcome) => outcome.side === 'yes');
  const noOutcome = market.outcomes.find((outcome) => outcome.side === 'no');
  const isTrailEnabled = !isStandardEvent && range === 'LIVE';
  const yesTrail = useLiveQuoteTrail(market, yesOutcome, isTrailEnabled);
  const noTrail = useLiveQuoteTrail(market, noOutcome, isTrailEnabled);
  const historyPoints = historyQuery.data?.points;
  const yesLabel = yesOutcome?.label ?? strings('predict.market_details.yes');
  const noLabel =
    noOutcome?.label && noOutcome.label !== yesOutcome?.label
      ? noOutcome.label
      : strings('predict.market_details.no');
  // Same plotted inputs must keep the same series array. A list scroll or a
  // quote for another Market re-renders this header without moving this line.
  const series = useMemo<MarketHistorySeries[]>(() => {
    const points = historyPoints ?? [];
    const extendPoints = (
      field: 'yesPrice' | 'noPrice',
      trail: readonly PredictMarketChartPoint[],
    ) => {
      const chartPoints = toChartPoints(points, field);
      if (!isStandardEvent) {
        return appendLiveQuoteTrail(chartPoints, trail);
      }
      const side = field === 'noPrice' ? 'no' : 'yes';
      return appendLiveEndpoint(chartPoints, market, side);
    };

    return [
      ...(yesOutcome
        ? [
            {
              id: yesOutcome.id,
              label: yesLabel,
              color: colors.primary.default,
              points: extendPoints('yesPrice', yesTrail),
            },
          ]
        : []),
      ...(noOutcome
        ? [
            {
              id: noOutcome.id,
              label: noLabel,
              color: colors.error.default,
              points: extendPoints('noPrice', noTrail),
            },
          ]
        : []),
    ];
  }, [
    colors.error.default,
    colors.primary.default,
    historyPoints,
    isStandardEvent,
    market,
    noLabel,
    noOutcome,
    noTrail,
    yesLabel,
    yesOutcome,
    yesTrail,
  ]);

  return (
    <MarketHistoryContent
      ranges={isStandardEvent ? STANDARD_HISTORY_RANGES : GAME_HISTORY_RANGES}
      range={range}
      onRangeChange={setRange}
      series={series}
      isLoading={historyQuery.isLoading && !historyQuery.data}
      isError={historyQuery.isError && !historyQuery.data}
      onRetry={() => historyQuery.refetch()}
    />
  );
};

/** The id a disabled history slot queries with; it never fetches. */
const NO_MARKET_ID = '' as PredictEntityId;

interface GameHistoryLine {
  market: PredictMarket;
  outcome: PredictOutcome;
}

interface PredictGameMarketHistoryProps {
  venueId: PredictVenueId;
  game?: PredictGame;
  home: GameHistoryLine & { team: PredictTeam };
  away: GameHistoryLine & { team: PredictTeam };
  /** The draw of a 3-way result, charted between the two Teams. */
  draw?: GameHistoryLine;
}

const toGameLinePoints = (
  points: readonly PredictMarketHistoryPoint[] | undefined,
  side: PredictOutcome['side'],
  trail: readonly PredictMarketChartPoint[],
) =>
  appendLiveQuoteTrail(
    toChartPoints(points ?? [], side === 'no' ? 'noPrice' : 'yesPrice'),
    trail,
  );

export const PredictGameMarketHistory = ({
  venueId,
  game,
  home,
  away,
  draw,
}: PredictGameMarketHistoryProps) => {
  const { colors } = useTheme();
  const [range, setRange] = useState<PredictMarketHistoryRange>('ALL');
  const isLive = range === 'LIVE';
  const homeHistory = useMarketHistory(venueId, home.market.id, range);
  const awayHistory = useMarketHistory(venueId, away.market.id, range);
  // A fixed slot keeps the hook order stable for a Game without a draw.
  const drawHistory = useMarketHistory(
    venueId,
    draw?.market.id ?? NO_MARKET_ID,
    range,
    Boolean(draw),
  );
  const homeTrail = useLiveQuoteTrail(home.market, home.outcome, isLive);
  const awayTrail = useLiveQuoteTrail(away.market, away.outcome, isLive);
  const drawTrail = useLiveQuoteTrail(
    draw?.market,
    draw?.outcome,
    isLive && Boolean(draw),
  );
  const histories = draw
    ? [homeHistory, awayHistory, drawHistory]
    : [homeHistory, awayHistory];
  const hasCompleteData = histories.every((history) => history.data);
  const homePoints = homeHistory.data?.points;
  const awayPoints = awayHistory.data?.points;
  const drawPoints = drawHistory.data?.points;
  const homeLabel = getTeamAbbreviation(home.team, away.team);
  const awayLabel = getTeamAbbreviation(away.team, home.team);
  const drawLabel = strings('predict_next.event.game_draw_label');
  const teamColors = useGameTeamColors(game);
  const homeColor = teamColors.home;
  const awayColor = teamColors.away;
  const drawColor = colors.icon.alternative;
  const homeOutcomeId = home.outcome.id;
  const homeOutcomeSide = home.outcome.side;
  const awayOutcomeId = away.outcome.id;
  const awayOutcomeSide = away.outcome.side;
  const drawOutcomeId = draw?.outcome.id;
  const drawOutcomeSide = draw?.outcome.side;
  // Each line plots the last-traded probability of the Outcome that
  // carries that Game Selection. A score tick or live quote on a non-LIVE
  // range must not change this array's identity and rebuild d3 paths.
  const series = useMemo<MarketHistorySeries[]>(() => {
    const homeSeries: MarketHistorySeries = {
      id: homeOutcomeId,
      label: homeLabel,
      accessibilityLabel: home.team.name,
      color: homeColor,
      points: toGameLinePoints(homePoints, homeOutcomeSide, homeTrail),
    };
    const awaySeries: MarketHistorySeries = {
      id: awayOutcomeId,
      label: awayLabel,
      accessibilityLabel: away.team.name,
      color: awayColor,
      points: toGameLinePoints(awayPoints, awayOutcomeSide, awayTrail),
    };
    if (drawOutcomeId === undefined || drawOutcomeSide === undefined) {
      return [homeSeries, awaySeries];
    }
    return [
      homeSeries,
      {
        id: drawOutcomeId,
        label: drawLabel,
        color: drawColor,
        points: toGameLinePoints(drawPoints, drawOutcomeSide, drawTrail),
      },
      awaySeries,
    ];
  }, [
    away.team.name,
    awayColor,
    awayLabel,
    awayOutcomeId,
    awayOutcomeSide,
    awayPoints,
    awayTrail,
    drawColor,
    drawLabel,
    drawOutcomeId,
    drawOutcomeSide,
    drawPoints,
    drawTrail,
    home.team.name,
    homeColor,
    homeLabel,
    homeOutcomeId,
    homeOutcomeSide,
    homePoints,
    homeTrail,
  ]);

  return (
    <MarketHistoryContent
      ranges={GAME_HISTORY_RANGES}
      range={range}
      onRangeChange={setRange}
      series={series}
      isLoading={
        histories.some((history) => history.isLoading) && !hasCompleteData
      }
      isError={histories.some((history) => history.isError) && !hasCompleteData}
      onRetry={() => histories.forEach((history) => history.refetch())}
    />
  );
};

const getYesAskProbability = (market: PredictMarket) => {
  const percent = getAskPricePercent(
    market.outcomes.find((outcome) => outcome.side === 'yes')?.askPrice,
  );
  return percent === undefined ? undefined : percent / 100;
};

const TopMarketsLegend = ({
  series,
}: {
  series: readonly MarketHistorySeries[];
}) => (
  <Box
    className="flex-row flex-wrap gap-x-4 gap-y-2"
    testID={PredictMarketHistoryTestIds.LEGEND}
  >
    {series.map((entry) => (
      <Box
        key={entry.id}
        className="max-w-full flex-row items-center gap-1"
        testID={PredictMarketHistoryTestIds.legendItem(entry.id)}
      >
        <Box
          style={[styles.legendDot, { backgroundColor: entry.color }]}
          className="rounded-full"
        />
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          numberOfLines={1}
          ellipsizeMode="tail"
          className="shrink"
        >
          {entry.label}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          testID={PredictMarketHistoryTestIds.legendValue(entry.id)}
        >
          {entry.endValue === undefined || entry.endValue === null
            ? '–'
            : formatChartValue(entry.endValue)}
        </Text>
      </Box>
    ))}
  </Box>
);

interface PredictTopMarketsHistoryProps {
  venueId: PredictVenueId;
  /** One to three Markets in rank order; extras are not charted. */
  markets: readonly PredictMarket[];
}

/**
 * Charts a standard Event's top Markets, one yes-price line each, with a
 * legend of their live yes ask. Each line's end label shows that same ask so
 * a Market never reads as two different percents.
 */
export const PredictTopMarketsHistory = ({
  venueId,
  markets,
}: PredictTopMarketsHistoryProps) => {
  const { colors } = useTheme();
  const [range, setRange] = useState<PredictMarketHistoryRange>('ALL');
  const [first, second, third] = markets;
  // Theme colors in rank order, so the lines follow light and dark mode.
  const firstColor = colors.success.default;
  const secondColor = colors.primary.default;
  const thirdColor = colors.warning.default;
  // Fixed slots keep the hook order stable when fewer Markets are charted.
  const firstHistory = useMarketHistory(
    venueId,
    first?.id ?? '',
    range,
    Boolean(first),
  );
  const secondHistory = useMarketHistory(
    venueId,
    second?.id ?? '',
    range,
    Boolean(second),
  );
  const thirdHistory = useMarketHistory(
    venueId,
    third?.id ?? '',
    range,
    Boolean(third),
  );
  const histories = [firstHistory, secondHistory, thirdHistory];
  const charted = [first, second, third].flatMap((market, index) =>
    market ? [{ market, history: histories[index] }] : [],
  );
  const hasCompleteData = charted.every(({ history }) => history.data);
  const firstPoints = firstHistory.data?.points;
  const secondPoints = secondHistory.data?.points;
  const thirdPoints = thirdHistory.data?.points;
  const series = useMemo<MarketHistorySeries[]>(() => {
    const slots = [
      { market: first, points: firstPoints, color: firstColor },
      { market: second, points: secondPoints, color: secondColor },
      { market: third, points: thirdPoints, color: thirdColor },
    ];
    return slots.flatMap(({ market, points, color }) => {
      if (!market) {
        return [];
      }
      const yesOutcome = market.outcomes.find(
        (outcome) => outcome.side === 'yes',
      );
      return [
        {
          id: market.id,
          label: yesOutcome?.label ?? market.question,
          color,
          points: appendLiveEndpoint(
            toChartPoints(points ?? [], 'yesPrice'),
            market,
            'yes',
          ),
          // No ask: a dash, as in the legend, not the last plotted value.
          endValue: getYesAskProbability(market) ?? null,
        },
      ];
    });
  }, [
    first,
    firstColor,
    firstPoints,
    second,
    secondColor,
    secondPoints,
    third,
    thirdColor,
    thirdPoints,
  ]);

  return (
    <MarketHistoryContent
      ranges={STANDARD_HISTORY_RANGES}
      range={range}
      onRangeChange={setRange}
      series={series}
      isLoading={
        charted.some(({ history }) => history.isLoading) && !hasCompleteData
      }
      isError={
        charted.some(({ history }) => history.isError) && !hasCompleteData
      }
      onRetry={() => {
        charted.forEach(({ history }) => history.refetch());
      }}
      legend={<TopMarketsLegend series={series} />}
      endpointLabelStyle={markets.length >= 3 ? 'value-only' : undefined}
    />
  );
};
