import React, { useEffect, useState } from 'react';
import { Pressable as NativePressable, type TextStyle } from 'react-native';
import {
  Box,
  ButtonBase,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { Image as ExpoImage } from 'expo-image';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import type {
  PredictIndexLive,
  PredictIndexPoint,
} from '../../contracts/v1/liveData';
import type { PredictEvent, PredictMarket, PredictOutcome } from '../../types';
import { formatVolume, getAskPricePercent } from '../shared/formatting';
import { isOutcomeTradeable } from '../shared/tradeable';
import {
  formatWindowPrice,
  formatWindowTimer,
  getEventLiveWindow,
  getWindowPriceDelta,
  getWindowTimeRemainingMs,
  useLiveIndexSeries,
  useLiveWindowAllowed,
  useLiveWindowVisible,
  usePriceToBeatRefresh,
  useSharedNowMs,
  useWindowRollover,
  type PredictEventLiveWindow,
  type WindowPriceDelta,
} from '../window';
import {
  EventCardUpDownTestIds as TestIds,
  type UpDownPhase,
} from './EventCardUpDown.testIds';
import { EventCard } from './internal/EventCard';
import { UpDownChart, type UpDownChartTone } from './UpDownChart';

/**
 * How the Up and Down buttons write the odds: a percent, like the standard
 * cards (PRED-1595) and the Polymarket card. An open Market is never certain,
 * so asks that would round to 0% or 100% read "<1%" and ">99%".
 */
export const formatUpDownOdds = (
  askPrice: PredictOutcome['askPrice'],
): string | undefined => {
  const percent = getAskPricePercent(askPrice);
  if (percent === undefined) {
    return undefined;
  }
  if (percent > 0 && percent < 1) {
    return '<1%';
  }
  if (percent > 99 && percent < 100) {
    return '>99%';
  }
  return `${Math.round(percent)}%`;
};

/** The last stretch of a window: the dot and the timer turn red. */
export const UP_DOWN_FINAL_SECONDS_MS = 60_000;

const MS_PER_MINUTE = 60_000;

const TABULAR_NUMS: TextStyle = { fontVariant: ['tabular-nums'] };

export interface EventCardUpDownProps {
  event: PredictEvent;
  onPress: () => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
}

interface UpDownContentProps extends EventCardUpDownProps {
  liveWindow: PredictEventLiveWindow;
}

const SIDES = [
  {
    side: 'yes',
    labelKey: 'predict_next.up_down.side_up',
    testId: TestIds.up,
    className: 'h-10 flex-1 rounded-full bg-success-muted px-2',
    color: TextColor.SuccessDefault,
  },
  {
    side: 'no',
    labelKey: 'predict_next.up_down.side_down',
    testId: TestIds.down,
    className: 'h-10 flex-1 rounded-full bg-error-muted px-2',
    color: TextColor.ErrorDefault,
  },
] as const;

/** The 40pt pills reach a 48pt touch target. */
const PILL_HIT_SLOP = { top: 4, bottom: 4 };

/**
 * The status line per phase: the colour of its dot and timer, the dot's halo
 * and shape, and the label a screen reader says for the line. Colour is not
 * the only cue: a delayed price draws the dot as an outlined ring (also in
 * the last minute), and a paused or ended round has a grey dot.
 */
const PHASE_STATUS: Record<
  UpDownPhase,
  {
    color: TextColor;
    haloClassName: string;
    dotClassName: string;
    accessibilityLabelKey: string;
  }
> = {
  live: {
    color: TextColor.SuccessDefault,
    haloClassName: 'bg-success-muted',
    dotClassName: 'size-1.5 bg-success-default',
    accessibilityLabelKey:
      'predict_next.up_down.status_live_accessibility_label',
  },
  stale: {
    color: TextColor.TextAlternative,
    haloClassName: 'bg-muted',
    dotClassName: 'size-2 border-2 border-icon-alternative bg-transparent',
    accessibilityLabelKey:
      'predict_next.up_down.status_stale_accessibility_label',
  },
  closing: {
    color: TextColor.ErrorDefault,
    haloClassName: 'bg-error-muted',
    dotClassName: 'size-1.5 bg-error-default',
    accessibilityLabelKey:
      'predict_next.up_down.status_closing_accessibility_label',
  },
  closingStale: {
    color: TextColor.ErrorDefault,
    haloClassName: 'bg-error-muted',
    dotClassName: 'size-2 border-2 border-error-default bg-transparent',
    accessibilityLabelKey:
      'predict_next.up_down.status_closing_stale_accessibility_label',
  },
  paused: {
    color: TextColor.TextAlternative,
    haloClassName: 'bg-muted',
    dotClassName: 'size-1.5 bg-icon-alternative',
    accessibilityLabelKey:
      'predict_next.up_down.status_paused_accessibility_label',
  },
  closed: {
    color: TextColor.TextAlternative,
    haloClassName: 'bg-muted',
    dotClassName: 'size-1.5 bg-icon-alternative',
    accessibilityLabelKey: 'predict_next.up_down.status_closed',
  },
};

const DELTA_TONE: Record<WindowPriceDelta['direction'], UpDownChartTone> = {
  up: 'success',
  down: 'error',
  flat: 'neutral',
};

const DELTA_LABEL_KEY: Record<WindowPriceDelta['direction'], string> = {
  up: 'predict_next.up_down.delta_above_target',
  down: 'predict_next.up_down.delta_below_target',
  flat: 'predict_next.up_down.delta_at_target',
};

interface PhaseInput {
  remainingMs: number;
  /** The live price stopped arriving (`stale` or `stopped`). */
  isPriceStale: boolean;
  /** No live watch runs: the device or the screen does not allow one. */
  isPaused: boolean;
}

/**
 * `closed`: the window is past its close and waits for the Feed to hand over
 * the next one. `paused`: no live price is watched. A delayed price keeps its
 * cue in the last minute (`closingStale`).
 */
export const getUpDownPhase = ({
  remainingMs,
  isPriceStale,
  isPaused,
}: PhaseInput): UpDownPhase => {
  if (remainingMs <= 0) {
    return 'closed';
  }
  if (isPaused) {
    return 'paused';
  }
  if (remainingMs <= UP_DOWN_FINAL_SECONDS_MS) {
    return isPriceStale ? 'closingStale' : 'closing';
  }
  return isPriceStale ? 'stale' : 'live';
};

/**
 * The time left as a screen reader says it: whole minutes, and one value for
 * the last minute. It changes at most once a minute, so a focused screen
 * reader is not interrupted each second, and it is never read as a clock
 * time ("two fourteen").
 */
const getSpokenTimeLeft = (remainingMs: number): string => {
  if (remainingMs <= UP_DOWN_FINAL_SECONDS_MS) {
    return strings('predict_next.up_down.time_left_under_one_minute');
  }
  const minutes = Math.floor(remainingMs / MS_PER_MINUTE);
  return minutes === 1
    ? strings('predict_next.up_down.time_left_one_minute')
    : strings('predict_next.up_down.time_left_minutes', { minutes });
};

/**
 * The chart's values: the thinned series, ending at the newest tick. The
 * series keeps a tick only every few seconds, but the gap and the tone use
 * the newest tick, so the end dot is drawn from that same value and never
 * sits on the other side of the target.
 */
const toChartValues = (
  points: readonly PredictIndexPoint[],
  latest: PredictIndexLive | undefined,
): number[] => {
  const values = points.map((point) => Number(point.value));
  if (!latest) {
    return values;
  }
  const last = points[points.length - 1];
  const latestValue = Number(latest.average60s);
  if (last?.time === latest.observedAt) {
    values[values.length - 1] = latestValue;
  } else if (!last || Date.parse(latest.observedAt) > Date.parse(last.time)) {
    values.push(latestValue);
  }
  return values;
};

/**
 * The chart's values, with the same identity while the data is the same.
 * `useLiveIndexSeries` gives a new `points` array on each flush; the last
 * point, the length and the newest tick say whether the data changed.
 */
const useChartValues = (
  points: readonly PredictIndexPoint[],
  latest: PredictIndexLive | undefined,
) => {
  const last = points[points.length - 1];
  const key = `${points.length}|${last?.time}|${last?.value}|${latest?.observedAt}|${latest?.average60s}`;
  const [held, setHeld] = useState(() => ({
    key,
    values: toChartValues(points, latest),
  }));
  if (held.key === key) {
    return held.values;
  }
  // Derived state, updated during render: the data changed.
  const next = { key, values: toChartValues(points, latest) };
  setHeld(next);
  return next.values;
};

interface UpDownStatusProps {
  eventId: PredictEvent['id'];
  endsAt: PredictEventLiveWindow['endsAt'];
  isPriceStale: boolean;
  isPaused: boolean;
  /** Called when the window closes (and once on mount), so the card turns its
   * live work off without subscribing to the clock itself. */
  onClosedChange: (isClosed: boolean) => void;
}

/**
 * The status line: a dot and the `MM:SS` timer ("Round ended" once closed).
 * With the pills, it is the only part of the card that subscribes to the
 * shared one-second clock, so the chart does not re-render each second. It
 * is its own screen-reader stop, with a label that changes at most once a
 * minute.
 */
const UpDownStatus = React.memo(
  ({
    eventId,
    endsAt,
    isPriceStale,
    isPaused,
    onClosedChange,
  }: UpDownStatusProps) => {
    const nowMs = useSharedNowMs();
    const remainingMs = getWindowTimeRemainingMs({ endsAt }, nowMs) ?? 0;
    const isClosed = remainingMs === 0;
    useEffect(() => {
      onClosedChange(isClosed);
    }, [isClosed, onClosedChange]);

    const phase = getUpDownPhase({ remainingMs, isPriceStale, isPaused });
    const status = PHASE_STATUS[phase];
    return (
      <Box
        className="flex-row items-center gap-1"
        accessible
        accessibilityLabel={strings(status.accessibilityLabelKey, {
          time: getSpokenTimeLeft(remainingMs),
        })}
        testID={TestIds.status(eventId)}
      >
        <Box
          className={`size-3 items-center justify-center rounded-full ${status.haloClassName}`}
        >
          <Box
            className={`rounded-full ${status.dotClassName}`}
            testID={TestIds.statusDot(eventId, phase)}
          />
        </Box>
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Regular}
          color={status.color}
          style={TABULAR_NUMS}
          testID={TestIds.countdown(eventId)}
        >
          {isClosed
            ? strings('predict_next.up_down.status_closed')
            : formatWindowTimer(remainingMs)}
        </Text>
      </Box>
    );
  },
);

/** True once the window's close time has passed on `nowMs`. */
const isWindowOver = (
  endsAt: PredictEventLiveWindow['endsAt'],
  nowMs: number,
): boolean => (getWindowTimeRemainingMs({ endsAt }, nowMs) ?? 0) === 0;

interface UpDownPillsProps {
  event: PredictEvent;
  market: PredictMarket;
  endsAt: PredictEventLiveWindow['endsAt'];
  onOrder?: EventCardUpDownProps['onOrder'];
}

/**
 * The Up and Down pills. They read the shared clock themselves, like the
 * status line, so they turn off in the same render that shows the close, and
 * a press checks the close time again: a tap between the close and the next
 * tick never opens the Order Flow for a closed window. The side names are
 * the app's own words, not the Venue's Outcome labels.
 */
const UpDownPills = ({ event, market, endsAt, onOrder }: UpDownPillsProps) => {
  const isClosed = isWindowOver(endsAt, useSharedNowMs());
  return (
    <Box className="flex-row gap-2">
      {SIDES.map(({ side, labelKey, testId, className, color }) => {
        const outcome = market.outcomes.find((item) => item.side === side);
        if (!outcome) {
          return null;
        }
        const sideLabel = strings(labelKey);
        const formattedPrice = formatUpDownOdds(outcome.askPrice);
        const price = formattedPrice ?? '—';
        return (
          <ButtonBase
            key={side}
            testID={testId(event.id)}
            className={className}
            hitSlop={PILL_HIT_SLOP}
            isDisabled={
              !onOrder || isClosed || !isOutcomeTradeable(market, outcome)
            }
            accessibilityLabel={strings(
              'predict_next.event.standard_outcome_accessibility_label',
              {
                title: event.title,
                outcome: sideLabel,
                price:
                  formattedPrice ??
                  strings('predict.market_groups.price_unavailable'),
              },
            )}
            onPress={() => {
              if (!isWindowOver(endsAt, Date.now())) {
                onOrder?.(event, market, outcome);
              }
            }}
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={color}
              numberOfLines={1}
            >
              {sideLabel} · {price}
            </Text>
          </ButtonBase>
        );
      })}
    </Box>
  );
};

const getWindowMinutes = (liveWindow: PredictEventLiveWindow) => {
  const minutes =
    (Date.parse(liveWindow.endsAt) - Date.parse(liveWindow.startsAt)) /
    MS_PER_MINUTE;
  return Number.isFinite(minutes) && minutes > 0
    ? Math.round(minutes)
    : undefined;
};

interface ChartCaptionInput {
  isClosed: boolean;
  hasValues: boolean;
  isPaused: boolean;
  isPriceStale: boolean;
  hasPriceToBeat: boolean;
}

/**
 * The short neutral note the chart shows in place of the target pill: why
 * there is no line, or that the round is still setting its target.
 */
const getChartCaption = ({
  isClosed,
  hasValues,
  isPaused,
  isPriceStale,
  hasPriceToBeat,
}: ChartCaptionInput): string | undefined => {
  if (isClosed) {
    return hasValues
      ? undefined
      : strings('predict_next.up_down.status_closed');
  }
  if (!hasValues && isPaused) {
    return strings('predict_next.up_down.chart_paused');
  }
  if (!hasValues && isPriceStale) {
    return strings('predict_next.up_down.chart_delayed');
  }
  if (!hasPriceToBeat) {
    return strings('predict_next.up_down.chart_setting_target');
  }
  return undefined;
};

const UpDownContent = ({
  event,
  liveWindow,
  onPress,
  onOrder,
}: UpDownContentProps) => {
  const tw = useTailwind();
  const { window: windowInfo, endsAt, market } = liveWindow;
  // Set by the status line when the window closes. The card itself never
  // reads the clock.
  const [isClosed, setIsClosed] = useState(false);

  // One gate for all the card's live work: the card is on screen (route
  // focus, the Explore tab, the Feed's scrolled block) and the device allows
  // live reads.
  const isVisible = useLiveWindowVisible();
  const isLiveAllowed = useLiveWindowAllowed();
  const canRead = isVisible && isLiveAllowed;

  // A closed window hands over to the next one through the Feed. After the
  // last try the card drops its `index` watch and stays in its ended state
  // until the surface drops the window.
  const hasGivenUp = useWindowRollover(event.venueId, event.id, isClosed, {
    canRead,
  });

  // With the open time, a `no_live_data` error right after a roll-over waits
  // out the open grace instead of counting toward the series' error limit.
  const series = useLiveIndexSeries(event.venueId, event.id, {
    enabled: canRead && !hasGivenUp,
    opensAt: liveWindow.startsAt,
  });
  const isPriceStale = series.status === 'stale' || series.status === 'stopped';
  const isPaused = series.status === 'idle';
  const chartValues = useChartValues(series.points, series.latest);

  const { priceToBeat, priceDecimals } = windowInfo;
  // The Venue sets the price to beat and opens the Market (`initialized` to
  // `active`) some seconds after the window opens, often after the Feed
  // handed this window over. Read the Feed again until both have happened:
  // the same read brings the Market's first prices. The Market's status never
  // closes the card: only its timer does.
  const isAwaitingOpen = !priceToBeat || market.status === 'initialized';
  usePriceToBeatRefresh(event.venueId, event.id, {
    opensAt: liveWindow.startsAt,
    closesAt: endsAt,
    enabled: isAwaitingOpen && canRead && !isClosed && !hasGivenUp,
  });
  // A window with no price to beat yet has no target line and no gap.
  const delta = getWindowPriceDelta(
    series.latest?.average60s,
    priceToBeat,
    priceDecimals,
  );
  const deltaLabel = delta
    ? strings(DELTA_LABEL_KEY[delta.direction], { amount: delta.label })
    : undefined;
  const target = priceToBeat ? Number(priceToBeat) : undefined;
  const chartCaption = getChartCaption({
    isClosed: isClosed || hasGivenUp,
    hasValues: chartValues.length > 0,
    isPaused,
    isPriceStale,
    hasPriceToBeat: Boolean(priceToBeat),
  });
  const price = formatWindowPrice(series.latest?.average60s, priceDecimals);
  let chartAccessibilityLabel: string;
  if (price && deltaLabel) {
    chartAccessibilityLabel = strings(
      'predict_next.up_down.chart_accessibility_label',
      { price, delta: deltaLabel },
    );
  } else if (price) {
    chartAccessibilityLabel = strings(
      'predict_next.up_down.chart_price_accessibility_label',
      { price },
    );
  } else {
    chartAccessibilityLabel =
      chartCaption ?? strings('predict_next.up_down.chart_waiting');
  }
  const minutes = getWindowMinutes(liveWindow);
  const title =
    minutes === undefined
      ? event.title
      : strings('predict_next.up_down.card_title', {
          coin: windowInfo.coin,
          minutes,
        });
  const volume = formatVolume(event.volume);

  return (
    <EventCard.Root
      testID={TestIds.root(event.venueId, event.id)}
      twClassName="gap-3 p-4"
    >
      {/* Touch only: the title is the card's button for screen readers, and
          the status line and the chart are their own stops. */}
      <EventCard.Pressable
        onPress={onPress}
        accessible={false}
        testID={TestIds.content(event.venueId, event.id)}
      >
        <Box className="gap-3.5">
          <Box className="flex-row items-center gap-2">
            <Box
              className="size-8 items-center justify-center overflow-hidden rounded-md bg-muted"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {event.imageUrl ? (
                <ExpoImage
                  source={event.imageUrl}
                  style={tw.style('h-full w-full')}
                  contentFit="cover"
                  recyclingKey={event.imageUrl}
                />
              ) : (
                <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Bold}>
                  {windowInfo.coin.slice(0, 1)}
                </Text>
              )}
            </Box>
            <Box className="min-w-0 flex-1">
              <NativePressable
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={title}
                testID={TestIds.header(event.id)}
              >
                <Text
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Regular}
                  numberOfLines={2}
                  testID={TestIds.title(event.id)}
                >
                  {title}
                </Text>
              </NativePressable>
              <UpDownStatus
                eventId={event.id}
                endsAt={endsAt}
                isPriceStale={isPriceStale}
                isPaused={isPaused}
                onClosedChange={setIsClosed}
              />
            </Box>
          </Box>
          <Box className="-mx-4">
            <UpDownChart
              values={chartValues}
              priceToBeat={
                target !== undefined && Number.isFinite(target)
                  ? target
                  : undefined
              }
              deltaLabel={deltaLabel}
              caption={chartCaption}
              tone={delta ? DELTA_TONE[delta.direction] : 'neutral'}
              isMuted={isPriceStale || isPaused || isClosed || hasGivenUp}
              isLoading={series.status === 'loading'}
              accessibilityLabel={chartAccessibilityLabel}
              testID={TestIds.chart(event.id)}
            />
          </Box>
        </Box>
      </EventCard.Pressable>
      <UpDownPills
        event={event}
        market={market}
        endsAt={endsAt}
        onOrder={onOrder}
      />
      {volume === undefined ? null : (
        <NativePressable
          onPress={onPress}
          accessible={false}
          style={tw.style('pt-1')}
          testID={TestIds.footer(event.id)}
        >
          <Text
            variant={TextVariant.BodyXs}
            fontWeight={FontWeight.Regular}
            color={TextColor.TextAlternative}
            testID={TestIds.volume(event.id)}
          >
            {strings('predict_next.event.card_volume_label', { volume })}
          </Text>
        </NativePressable>
      )}
    </EventCard.Root>
  );
};

/**
 * A crypto Up/Down round as a feed card (Figma variant A, "Card · btc"): the
 * coin mark, a title with the window length, a status line (a dot and the
 * `MM:SS` timer), the live chart, a wide Up and a wide Down pill priced from
 * the `market` topic, and the volume. The dot and the timer are red in the
 * last 60 seconds. At the close the card shows "Round ended" and moves to the
 * next window through the Feed, with no result of its own. The card opens the
 * Event; a pill opens the Order Flow.
 *
 * It renders nothing for an Event without a valid live window. Callers choose
 * it with `getEventLiveWindow`, and only while the Up/Down flag is on.
 */
export const EventCardUpDown = (props: EventCardUpDownProps) => {
  const liveWindow = getEventLiveWindow(props.event);
  // Keyed by the Event: a list that keys or recycles its cells by position
  // (Explore's carousel) must not carry one window's closed or given-up state
  // into the next window.
  return liveWindow ? (
    <UpDownContent key={props.event.id} {...props} liveWindow={liveWindow} />
  ) : null;
};
