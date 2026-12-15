import {
  array,
  coerce,
  enums,
  integer,
  mask,
  number,
  object,
  optional,
  refine,
  string,
  type Struct,
  unknown,
} from '@metamask/superstruct';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import type { PredictTennis } from '../../types';

/**
 * A non-negative whole number. Also read from a digit string, since the
 * backend contract (PRED-1773) does not pin numbers vs strings for counts.
 */
const count = coerce(
  refine(integer(), 'PredictTennisCount', (value) => value >= 0),
  string(),
  (value) => (/^\d+$/.test(value) ? Number(value) : value),
);

/** Current game points as shown (`0`, `15`, `40`, `AD`). Numbers read as text. */
const points = coerce(
  refine(string(), 'PredictTennisPoints', (value) => value.trim().length > 0),
  number(),
  (value) => String(value),
);

const side = enums(['home', 'away'] as const);

const tennisSet = object({
  home: count,
  away: count,
  homeTiebreak: optional(count),
  awayTiebreak: optional(count),
});

const tennisStruct = object({
  tour: optional(string()),
  tournamentName: optional(string()),
  round: optional(string()),
  bestOf: optional(count),
  sets: array(tennisSet),
  currentGame: optional(object({ home: points, away: points })),
  server: optional(side),
  seed: optional(object({ home: optional(count), away: optional(count) })),
}) as unknown as Struct<PredictTennis, unknown>;

/**
 * The optional `tennis` block of a Game, on REST and on the live stream. It is
 * presentation only, so a malformed block reads as absent (one dev log line)
 * instead of rejecting the Event or the live frame around it.
 */
export const tolerantTennis = coerce(
  optional(tennisStruct),
  unknown(),
  (value) => {
    if (value === undefined) {
      return undefined;
    }

    try {
      return mask(value, tennisStruct);
    } catch (error) {
      DevLogger.log(
        '[PredictNext] Dropped malformed Game `tennis` block; the Game stays',
        error instanceof Error ? error.message : error,
      );
      return undefined;
    }
  },
);
