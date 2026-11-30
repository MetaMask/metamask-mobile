import React, { useEffect, useState } from 'react';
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
import type { PredictIndexPoint } from '../../contracts/v1/liveData';
import type { PredictEvent, PredictMarket, PredictOutcome } from '../../types';
import { formatAskPricePercent, formatVolume } from '../shared/formatting';
import { isOutcomeTradeable } from '../shared/tradeable';
import {
  formatWindowTimer,
  getEventLiveWindow,
  getWindowPriceDelta,
  getWindowTimeRemainingMs,
  useLiveIndexSeries,
  useLiveWindowAllowed,
  usePriceToBeatRefresh,
  useSharedNowMs,
  useWindowRollover,
  type PredictEventLiveWindow,
  type WindowPriceDelta,
} from '../window';
import { EventCardUpDownTestIds as TestIds } from './EventCardUpDown.testIds';
import { EventCard } from './internal/EventCard';
import { UpDownChart, type UpDownChartTone } from './UpDownChart';

/**
 * How the Up and Down buttons write the odds: a percent, like the standard
 * cards (PRED-1595) and the Polymarket card. The Figma Hero writes cents
 * ("Up · 64¢"); `formatAskPrice` gives that if design wants it.
 */
const formatOdds = formatAskPricePercent;

/** The last stretch of a window: the dot and the timer turn red. */
export const UP_DOWN_FINAL_SECONDS_MS = 60_000;

const MS_PER_MINUTE = 60_000;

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

/**
 * `stale` is a live window whose price stopped arriving. A window past its
 * close stays in `closing` (timer 00:00, buttons off) until the Feed hands
 * over the next window.
 */
type UpDownPhase = 'live' | 'stale' | 'closing';

const SIDES = [
  {
    side: 'yes',
    testId: TestIds.up,
    className:
      'h-10 flex-1 rounded-full border border-success-muted bg-transparent',
    color: TextColor.SuccessDefault,
  },
  {
    side: 'no',
    testId: TestIds.down,
    className:
      'h-10 flex-1 rounded-full border border-error-muted bg-transparent',
    color: TextColor.ErrorDefault,
  },
] as const;

/**
 * The status line per phase: the colour of its dot and timer, the dot's halo,
 * and the label a screen reader says for the line. Colour is not the only cue:
 * a stale price draws the dot as an outlined ring, and the closing timer
 * counts down from 1:00. The Figma design has no phase word on the card.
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
    dotClassName: 'bg-success-default',
    accessibilityLabelKey:
      'predict_next.up_down.status_live_accessibility_label',
  },
  stale: {
    color: TextColor.TextAlternative,
    haloClassName: 'bg-muted',
    dotClassName: 'border border-icon-alternative bg-transparent',
    accessibilityLabelKey:
      'predict_next.up_down.status_stale_accessibility_label',
  },
  closing: {
    color: TextColor.ErrorDefault,
    haloClassName: 'bg-error-muted',
    dotClassName: 'bg-error-default',
    accessibilityLabelKey:
      'predict_next.up_down.status_closing_accessibility_label',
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

const getPhase = (remainingMs: number, isPriceStale: boolean): UpDownPhase => {
  if (remainingMs <= UP_DOWN_FINAL_SECONDS_MS) {
    return 'closing';
  }
  return isPriceStale ? 'stale' : 'live';
};

/**
 * The values of the series for the chart, with the same identity while the
 * data is the same. `useLiveIndexSeries` gives a new `points` array on each
 * flush; the last point and the length say whether the data changed.
 */
const usePointValues = (points: readonly PredictIndexPoint[]) => {
  const last = points[points.length - 1];
  const key = `${points.length}|${last?.time}|${last?.value}`;
  const [held, setHeld] = useState(() => ({
    key,
    values: points.map((point) => Number(point.value)),
  }));
  if (held.key === key) {
    return held.values;
  }
  // Derived state, updated during render: the data changed.
  const next = { key, values: points.map((point) => Number(point.value)) };
  setHeld(next);
  return next.values;
};

interface UpDownStatusProps {
  eventId: PredictEvent['id'];
  endsAt: PredictEventLiveWindow['endsAt'];
  isPriceStale: boolean;
  /** Called when the window closes (and once on mount), so the card turns its
   * pills off without subscribing to the clock itself. */
  onClosedChange: (isClosed: boolean) => void;
}

/**
 * The status line: a dot and the `MM:SS` timer. It is the only part of the
 * card that subscribes to the shared one-second clock, so the card around it
 * (the chart, the pills) does not re-render each second.
 */
const UpDownStatus = React.memo(
  ({ eventId, endsAt, isPriceStale, onClosedChange }: UpDownStatusProps) => {
    const nowMs = useSharedNowMs();
    const remainingMs = getWindowTimeRemainingMs({ endsAt }, nowMs) ?? 0;
    const isClosed = remainingMs === 0;
    useEffect(() => {
      onClosedChange(isClosed);
    }, [isClosed, onClosedChange]);

    const phase = getPhase(remainingMs, isPriceStale);
    const status = PHASE_STATUS[phase];
    const timer = formatWindowTimer(remainingMs);
    // One label for a screen reader: the phase and the time left, so the
    // phase is not told by colour alone. It is not its own `accessible`
    // element: the card's button reads it as part of its own description,
    // and TalkBack does not make it a separate stop.
    return (
      <Box
        twClassName="flex-row items-center gap-1"
        accessibilityLabel={strings(status.accessibilityLabelKey, {
          time: timer,
        })}
        testID={TestIds.status(eventId)}
      >
        <Box
          twClassName={`h-3 w-3 items-center justify-center rounded-full ${status.haloClassName}`}
        >
          <Box
            twClassName={`h-1.5 w-1.5 rounded-full ${status.dotClassName}`}
            testID={TestIds.statusDot(eventId, phase)}
          />
        </Box>
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Regular}
          color={status.color}
          testID={TestIds.countdown(eventId)}
        >
          {timer}
        </Text>
      </Box>
    );
  },
);

const getWindowMinutes = (liveWindow: PredictEventLiveWindow) => {
  const minutes =
    (Date.parse(liveWindow.endsAt) - Date.parse(liveWindow.startsAt)) /
    MS_PER_MINUTE;
  return Number.isFinite(minutes) && minutes > 0
    ? Math.round(minutes)
    : undefined;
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

  // A closed window hands over to the next one through the Feed. After the
  // last try the card hides itself and drops its `index` watch.
  const hasGivenUp = useWindowRollover(event.venueId, event.id, isClosed);

  const isLiveAllowed = useLiveWindowAllowed();
  // With the open time, a `no_live_data` error right after a roll-over waits
  // out the open grace instead of counting toward the series' error limit.
  const series = useLiveIndexSeries(event.venueId, event.id, {
    enabled: isLiveAllowed && !hasGivenUp,
    opensAt: liveWindow.startsAt,
  });
  const isPriceStale = series.status === 'stale' || series.status === 'stopped';
  const chartValues = usePointValues(series.points);

  const { priceToBeat, priceDecimals } = windowInfo;
  // The Venue sets the price to beat and opens the Market (`initialized` to
  // `active`) some seconds after the window opens, often after the Feed
  // handed this window over. Read the Feed again until both have happened:
  // the same read brings the Market's first prices. The Market's status never
  // closes the card: only its timer does.
  const isAwaitingOpen = !priceToBeat || market.status === 'initialized';
  usePriceToBeatRefresh(event.venueId, event.id, {
    opensAt: liveWindow.startsAt,
    enabled: isAwaitingOpen && isLiveAllowed && !isClosed && !hasGivenUp,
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
  const minutes = getWindowMinutes(liveWindow);
  const title =
    minutes === undefined
      ? event.title
      : strings('predict_next.up_down.card_title', {
          coin: windowInfo.coin,
          minutes,
        });
  const volume = formatVolume(event.volume);

  if (hasGivenUp) {
    return null;
  }

  return (
    <EventCard.Root
      testID={TestIds.root(event.venueId, event.id)}
      twClassName="gap-3 p-4"
    >
      <EventCard.Pressable
        onPress={onPress}
        accessibilityRole="button"
        testID={TestIds.content(event.venueId, event.id)}
      >
        <Box twClassName="gap-3.5">
          <Box twClassName="flex-row items-center gap-2">
            <Box twClassName="h-8 w-8 items-center justify-center overflow-hidden rounded-[6px] bg-muted">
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
            <Box twClassName="min-w-0 flex-1">
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Regular}
                numberOfLines={1}
                testID={TestIds.title(event.id)}
              >
                {title}
              </Text>
              <UpDownStatus
                eventId={event.id}
                endsAt={endsAt}
                isPriceStale={isPriceStale}
                onClosedChange={setIsClosed}
              />
            </Box>
          </Box>
          <Box twClassName="-mx-4">
            <UpDownChart
              values={chartValues}
              priceToBeat={
                target !== undefined && Number.isFinite(target)
                  ? target
                  : undefined
              }
              deltaLabel={deltaLabel}
              tone={delta ? DELTA_TONE[delta.direction] : 'neutral'}
              isLoading={series.status === 'loading'}
              testID={TestIds.chart(event.id)}
            />
          </Box>
        </Box>
      </EventCard.Pressable>
      <Box twClassName="flex-row gap-2">
        {SIDES.map(({ side, testId, className, color }) => {
          const outcome = market.outcomes.find((item) => item.side === side);
          if (!outcome) {
            return null;
          }
          const formattedPrice = formatOdds(outcome.askPrice);
          const price = formattedPrice ?? '—';
          return (
            <ButtonBase
              key={side}
              testID={testId(event.id)}
              twClassName={className}
              isDisabled={
                !onOrder || isClosed || !isOutcomeTradeable(market, outcome)
              }
              accessibilityLabel={strings(
                'predict_next.event.standard_outcome_accessibility_label',
                {
                  title: event.title,
                  outcome: outcome.label,
                  price:
                    formattedPrice ??
                    strings('predict.market_groups.price_unavailable'),
                },
              )}
              onPress={() => onOrder?.(event, market, outcome)}
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={color}
              >
                {outcome.label} · {price}
              </Text>
            </ButtonBase>
          );
        })}
      </Box>
      {volume === undefined ? null : (
        <Box twClassName="pt-1">
          <EventCard.Volume
            value={event.volume}
            testID={TestIds.volume(event.id)}
          />
        </Box>
      )}
    </EventCard.Root>
  );
};

/**
 * A crypto Up/Down round as a feed card (Figma variant A, "Card · btc"): the
 * coin mark, a title with the window length, a status line (a dot and the
 * `MM:SS` timer), the live chart, a wide Up and a wide Down pill priced from
 * the `market` topic, and the volume. The dot and the timer are red in the
 * last 60 seconds. At the close the card moves to the next window through
 * the Feed, with no result of its own. The card opens the Event; a pill opens
 * the Order Flow.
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
