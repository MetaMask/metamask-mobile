import React from 'react';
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

/** The status line: the colour of its dot and timer, and of the dot's halo. */
const PHASE_STATUS: Record<
  UpDownPhase,
  {
    color: TextColor;
    haloClassName: string;
    dotClassName: string;
  }
> = {
  live: {
    color: TextColor.SuccessDefault,
    haloClassName: 'bg-success-muted',
    dotClassName: 'bg-success-default',
  },
  stale: {
    color: TextColor.TextAlternative,
    haloClassName: 'bg-muted',
    dotClassName: 'bg-icon-alternative',
  },
  closing: {
    color: TextColor.ErrorDefault,
    haloClassName: 'bg-error-muted',
    dotClassName: 'bg-error-default',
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
  const nowMs = useSharedNowMs();
  const remainingMs = getWindowTimeRemainingMs({ endsAt }, nowMs) ?? 0;
  const isClosed = remainingMs === 0;

  const isLiveAllowed = useLiveWindowAllowed();
  const series = useLiveIndexSeries(event.venueId, event.id, {
    enabled: isLiveAllowed,
  });
  const phase = getPhase(
    remainingMs,
    series.status === 'stale' || series.status === 'stopped',
  );
  const status = PHASE_STATUS[phase];

  // A closed window hands over to the next one through the Feed.
  useWindowRollover(event.venueId, event.id, isClosed);

  const { priceToBeat, priceDecimals } = windowInfo;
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

  return (
    <EventCard.Root
      testID={TestIds.root(event.venueId, event.id)}
      twClassName="gap-3 p-4"
    >
      <EventCard.Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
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
              <Box
                twClassName="flex-row items-center gap-1"
                testID={TestIds.status(event.id)}
              >
                <Box
                  twClassName={`h-3 w-3 items-center justify-center rounded-full ${status.haloClassName}`}
                >
                  <Box
                    twClassName={`h-1.5 w-1.5 rounded-full ${status.dotClassName}`}
                  />
                </Box>
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Regular}
                  color={status.color}
                  accessibilityLabel={strings(
                    'predict_next.up_down.countdown_accessibility_label',
                    { time: formatWindowTimer(remainingMs) },
                  )}
                  testID={TestIds.countdown(event.id)}
                >
                  {formatWindowTimer(remainingMs)}
                </Text>
              </Box>
            </Box>
          </Box>
          <Box twClassName="-mx-4">
            <UpDownChart
              points={series.points}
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
          const price = formatOdds(outcome.askPrice) ?? '—';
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
                { title: event.title, outcome: outcome.label, price },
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
  return liveWindow ? (
    <UpDownContent {...props} liveWindow={liveWindow} />
  ) : null;
};
