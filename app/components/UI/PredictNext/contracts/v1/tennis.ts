import {
  array,
  coerce,
  enums,
  integer,
  mask,
  object,
  optional,
  refine,
  string,
  type Struct,
  unknown,
} from '@metamask/superstruct';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import type { PredictTennis } from '../../types';

/** Games or tiebreak points: a whole number, zero included. */
const count = refine(integer(), 'PredictTennisCount', (value) => value >= 0);

/** Best of, or a seed: a whole number above zero. An unseeded Player has none. */
const positiveCount = refine(
  integer(),
  'PredictTennisPositiveCount',
  (value) => value > 0,
);

/** Points of the game in play as shown (`0`, `15`, `40`, `AD`). */
const points = string();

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
  bestOf: optional(positiveCount),
  sets: array(tennisSet),
  currentGame: optional(object({ home: points, away: points })),
  server: optional(side),
  seed: optional(
    object({ home: optional(positiveCount), away: optional(positiveCount) }),
  ),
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
