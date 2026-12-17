import {
  array,
  coerce,
  defaulted,
  enums,
  literal,
  mask,
  nullable,
  number,
  object,
  optional,
  refine,
  string,
  tuple,
  type Struct,
  type as structType,
  unknown,
  union,
} from '@metamask/superstruct';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import { PredictError, PredictErrorCode } from '../../errors';
import { amount, decimal, httpsUrl, timestamp } from './primitives';
import { tolerantTennis } from './tennis';
import type {
  FetchFeedParams,
  PredictEvent,
  PredictFeed,
  PredictMarket,
  PredictMarketHistory,
  PredictSearchResults,
  PredictVenueStatus,
} from '../../types';

const venueId = refine(string(), 'PredictVenueId', (value) => value.length > 0);
const entityId = refine(
  string(),
  'PredictEntityId',
  (value) => value.length > 0,
);
const hexColor = refine(string(), 'PredictHexColor', (value) =>
  /^#[0-9a-f]{6}$/i.test(value),
);
const nonEmptyString = (name: string) =>
  refine(string(), name, (value) => value.trim().length > 0);
const settlementSourceName = refine(
  string(),
  'PredictSettlementSourceName',
  (value) => value.trim().length > 0,
);
const status = enums([
  'initialized',
  'active',
  'inactive',
  'closed',
  'determined',
  'disputed',
  'amended',
  'finalized',
] as const);
const venueStatus = enums(['available', 'degraded', 'unavailable'] as const);
const side = enums(['yes', 'no'] as const);
const marketHistoryRange = enums([
  'LIVE',
  '1D',
  '1W',
  '1M',
  '1Y',
  'ALL',
] as const);
const gameSelection = enums(['home', 'away', 'draw'] as const);
const gameStatus = enums([
  'scheduled',
  'in_progress',
  'delayed',
  'suspended',
  'postponed',
  'completed',
  'canceled',
] as const);

const teamSchema = object({
  name: string(),
  abbreviation: optional(string()),
  logoUrl: optional(httpsUrl),
  primaryColor: optional(hexColor),
  logoFacing: optional(enums(['left', 'right'] as const)),
});

const gameSchema = object({
  status: gameStatus,
  teamOrder: optional(enums(['away_first', 'home_first'] as const)),
  homeTeam: teamSchema,
  awayTeam: teamSchema,
  score: optional(
    object({
      home: string(),
      away: string(),
    }),
  ),
  period: optional(string()),
  clock: optional(string()),
  tennis: tolerantTennis,
  observedAt: timestamp,
});

const sportsContextSchema = object({
  sport: object({ id: entityId, label: string() }),
  competition: optional(object({ id: entityId, label: string() })),
  game: optional(gameSchema),
});

/**
 * An optional window field that is presentation only: a malformed value
 * reads as absent (with one dev log line) instead of dropping the whole
 * window, so one bad optional field cannot turn a live round into a standard
 * Event.
 */
const tolerantOptional = <TValue>(struct: Struct<TValue>, field: string) =>
  coerce(optional(struct), unknown(), (value) => {
    if (value === undefined) {
      return undefined;
    }

    try {
      return mask(value, struct);
    } catch (error) {
      DevLogger.log(
        `[PredictNext] Dropped malformed Event window field \`${field}\`; the window stays`,
        error instanceof Error ? error.message : error,
      );
      return undefined;
    }
  });

const cryptoUpDownWindowSchema = object({
  kind: literal('crypto_up_down'),
  coin: nonEmptyString('PredictWindowCoin'),
  // Kalshi leaves the price to beat unset just after the open. A missing key
  // reads as "not set yet", the same as an explicit null.
  priceToBeat: defaulted(nullable(amount), null),
  // Null until Kalshi determines the market (4 to 10 s after the close).
  settledPrice: tolerantOptional(nullable(amount), 'settledPrice'),
  priceDecimals: refine(
    number(),
    'PredictWindowPriceDecimals',
    (value) => Number.isInteger(value) && value >= 0 && value <= 12,
  ),
  indexName: nonEmptyString('PredictWindowIndexName'),
  averagingSeconds: refine(
    number(),
    'PredictWindowAveragingSeconds',
    (value) => Number.isInteger(value) && value > 0,
  ),
  next: tolerantOptional(
    object({ eventId: entityId, opensAt: timestamp }),
    'next',
  ),
});

/**
 * The Event's timed window. Presentation only, so a missing, unknown or
 * malformed window is dropped and the Event stays a standard Event, rather
 * than one bad field rejecting the whole Feed. To support a new window kind,
 * add its struct here and a branch to `getEventLiveWindow`.
 */
const eventWindowSchema = coerce(
  optional(cryptoUpDownWindowSchema),
  unknown(),
  (value) => {
    if (value === undefined) {
      return undefined;
    }

    try {
      return mask(value, cryptoUpDownWindowSchema);
    } catch (error) {
      DevLogger.log(
        '[PredictNext] Dropped unknown or malformed Event window; the Event renders as a standard Event',
        error instanceof Error ? error.message : error,
      );
      return undefined;
    }
  },
);

const settlementSourceSchema = object({
  name: settlementSourceName,
  url: httpsUrl,
});

const outcomeSchema = object({
  id: entityId,
  side,
  label: string(),
  askPrice: optional(decimal),
  bidPrice: optional(decimal),
  gameSelection: optional(gameSelection),
});

export const PredictMarketOptionSchema = object({
  type: literal('number'),
  value: refine(number(), 'PredictMarketOptionValue', Number.isFinite),
});

const nonEmptyGroupString = (name: string) =>
  refine(string(), name, (value) => value.trim().length > 0);

const pickGroupProperties = (value: unknown, keys: readonly string[]) => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return value;
  }

  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    keys.filter((key) => key in record).map((key) => [key, record[key]]),
  );
};

/** A group's card title, such as a Player's name; never blank when sent. */
const groupLabel = optional(nonEmptyGroupString('PredictMarketGroupLabel'));

const displayOrder = optional(
  refine(
    number(),
    'PredictMarketDisplayOrder',
    (value) => Number.isInteger(value) && value >= 0,
  ),
);

const marketSelectorGroupSchema = coerce(
  structType({
    key: nonEmptyGroupString('PredictMarketGroupKey'),
    groupType: literal('marketSelector'),
    marketType: nonEmptyGroupString('PredictMarketType'),
    option: PredictMarketOptionSchema,
    displayOrder,
    label: groupLabel,
  }),
  unknown(),
  (value) =>
    pickGroupProperties(value, [
      'key',
      'groupType',
      'marketType',
      'option',
      'displayOrder',
      'label',
    ]),
);

/**
 * A card of rows, one Market per row priced by its yes side, such as a
 * moneyline's options. Titled with `label` when the backend sends one.
 */
const choiceGroupSchema = coerce(
  structType({
    key: nonEmptyGroupString('PredictMarketGroupKey'),
    groupType: literal('choice'),
    displayOrder,
    label: groupLabel,
  }),
  unknown(),
  (value) =>
    pickGroupProperties(value, ['key', 'groupType', 'displayOrder', 'label']),
);

const unsupportedMarketGroupSchema = coerce(
  structType({
    key: nonEmptyGroupString('PredictMarketGroupKey'),
    groupType: refine(
      string(),
      'PredictMarketGroupType',
      (value) => value.trim().length > 0 && value !== 'marketSelector',
    ),
    label: groupLabel,
  }),
  unknown(),
  (value) => pickGroupProperties(value, ['key', 'groupType', 'label']),
);

export const PredictMarketGroupSchema = union([
  marketSelectorGroupSchema,
  choiceGroupSchema,
  unsupportedMarketGroupSchema,
]);

/**
 * A Market's group. Presentation only, so a malformed group is dropped and the
 * Market renders as a standard card, rather than one bad line rejecting the
 * whole Event.
 */
const marketGroupSchema = coerce(
  optional(PredictMarketGroupSchema),
  unknown(),
  (value) => {
    if (value === undefined) {
      return undefined;
    }

    try {
      return mask(value, PredictMarketGroupSchema);
    } catch (error) {
      const key =
        typeof value === 'object' && value !== null && 'key' in value
          ? String(value.key)
          : '';
      DevLogger.log(
        `[PredictNext] Dropped malformed Market group "${key}"; its Market renders as a standard card`,
        error instanceof Error ? error.message : error,
      );
      return undefined;
    }
  },
);

const layoutLevelSchema = object({
  key: nonEmptyGroupString('PredictMarketLayoutKey'),
  order: refine(number(), 'PredictMarketLayoutOrder', Number.isInteger),
});

const marketLayoutStruct = object({
  tab: layoutLevelSchema,
  section: layoutLevelSchema,
  subgroup: optional(layoutLevelSchema),
});

/**
 * Event screen placement. Presentation only, so a malformed layout is dropped
 * rather than rejecting the response; unknown keys are valid.
 */
const marketLayoutSchema = coerce(
  optional(marketLayoutStruct),
  unknown(),
  (value) => {
    try {
      return mask(value, marketLayoutStruct);
    } catch {
      return undefined;
    }
  },
);

/**
 * A Market's own image. Presentation only, so a malformed, non-HTTPS, blank,
 * or null value is dropped rather than rejecting the whole Event or Feed.
 */
const marketImageUrlSchema = coerce(optional(httpsUrl), unknown(), (value) => {
  if (value === undefined) {
    return undefined;
  }

  try {
    return mask(value, httpsUrl);
  } catch {
    return undefined;
  }
});

const binaryOutcomes = refine(
  tuple([outcomeSchema, outcomeSchema]),
  'BinaryOutcomes',
  (outcomes) => new Set(outcomes.map((outcome) => outcome.side)).size === 2,
);

/**
 * The side that won, once the Market is determined. Presentation only, so a
 * value other than `yes` or `no` (a venue adding a result) reads as no result
 * rather than rejecting the Event.
 */
const marketResultSchema = coerce(optional(side), unknown(), (value) =>
  value === 'yes' || value === 'no' ? value : undefined,
);

const marketSchema = object({
  id: entityId,
  question: string(),
  rules: optional(string()),
  outcomes: binaryOutcomes,
  status,
  result: marketResultSchema,
  group: marketGroupSchema,
  layout: marketLayoutSchema,
  imageUrl: marketImageUrlSchema,
  volume: optional(amount),
  volume24h: optional(amount),
  createdAt: optional(timestamp),
  updatedAt: optional(timestamp),
  opensAt: optional(timestamp),
  closesAt: optional(timestamp),
  resolvesAt: optional(timestamp),
});

const nonEmptyMarkets = refine(
  array(marketSchema),
  'NonEmptyMarkets',
  (markets) => markets.length > 0,
);

const eventSchema = object({
  venueId,
  id: entityId,
  title: string(),
  subtitle: optional(string()),
  rules: optional(string()),
  startsAt: optional(timestamp),
  closesAt: optional(timestamp),
  updatedAt: optional(timestamp),
  description: optional(string()),
  category: optional(string()),
  volume: optional(amount),
  volume24h: optional(amount),
  imageUrl: optional(httpsUrl),
  sports: optional(sportsContextSchema),
  window: eventWindowSchema,
  settlementSources: optional(array(settlementSourceSchema)),
  markets: nonEmptyMarkets,
});

const feedSchema = object({
  venueId,
  id: entityId,
  title: string(),
  events: array(eventSchema),
  nextCursor: optional(string()),
});

const searchResultsSchema = object({
  venueId,
  events: array(eventSchema),
});

const venueStatusSchema = object({
  venueId,
  status: venueStatus,
  checkedAt: timestamp,
  // Backend-owned venue metadata; absent when the venue has no agreement.
  termsUrl: optional(httpsUrl),
});

const marketHistoryPointSchema = refine(
  object({
    timestamp,
    yesPrice: decimal,
    noPrice: decimal,
  }),
  'ComplementaryMarketHistoryPrices',
  ({ yesPrice, noPrice }) => {
    const [yesWhole, yesFraction = ''] = yesPrice.split('.');
    const [noWhole, noFraction = ''] = noPrice.split('.');
    const scale = Math.max(yesFraction.length, noFraction.length);
    const yesUnits = BigInt(`${yesWhole}${yesFraction.padEnd(scale, '0')}`);
    const noUnits = BigInt(`${noWhole}${noFraction.padEnd(scale, '0')}`);

    return yesUnits + noUnits === 10n ** BigInt(scale);
  },
);

const marketHistorySchema = refine(
  object({
    venueId,
    marketId: entityId,
    range: marketHistoryRange,
    observedAt: timestamp,
    points: array(marketHistoryPointSchema),
  }),
  'OrderedMarketHistory',
  ({ observedAt, points }) => {
    const observedAtMs = Date.parse(observedAt);
    let previousTimestampMs = -Infinity;

    return points.every((point) => {
      const pointTimestampMs = Date.parse(point.timestamp);
      const isOrdered = pointTimestampMs > previousTimestampMs;
      previousTimestampMs = pointTimestampMs;
      return isOrdered && pointTimestampMs <= observedAtMs;
    });
  },
);

const eventsParamsSchema = object({
  cursor: optional(string()),
  limit: optional(refine(number(), 'PositiveLimit', (value) => value > 0)),
});

function parse<T>(value: unknown, schema: Struct<T, unknown>): T {
  try {
    return mask(value, schema);
  } catch {
    throw PredictError.from(PredictErrorCode.UNKNOWN, {
      message: 'Invalid Predict API response.',
    });
  }
}

export const parsePredictEvent = (value: unknown): PredictEvent =>
  parse(value, eventSchema) as unknown as PredictEvent;

export const parsePredictFeed = (value: unknown): PredictFeed =>
  parse(value, feedSchema) as unknown as PredictFeed;

export const parsePredictSearchResults = (
  value: unknown,
): PredictSearchResults =>
  parse(value, searchResultsSchema) as unknown as PredictSearchResults;

export const parsePredictMarket = (value: unknown): PredictMarket =>
  parse(value, marketSchema) as unknown as PredictMarket;

export const parsePredictMarketHistory = (
  value: unknown,
): PredictMarketHistory =>
  parse(value, marketHistorySchema) as unknown as PredictMarketHistory;

export const parsePredictVenueStatus = (value: unknown): PredictVenueStatus =>
  parse(value, venueStatusSchema) as unknown as PredictVenueStatus;

export const parseFetchFeedParams = (value: unknown): FetchFeedParams =>
  parse(value, eventsParamsSchema);
