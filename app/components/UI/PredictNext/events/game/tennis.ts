import type { TeamLogoVariant } from '../shared/ui';
import type {
  PredictEvent,
  PredictGame,
  PredictTennisSet,
  PredictTennisSide,
} from '../../types';

/** The Sport id the Predict API gives tennis Games. */
const TENNIS_SPORT_ID = 'tennis';

/**
 * Whether an Event is a tennis match: its Sport says so, or its Game carries
 * the tennis block. Either is enough, so a match still reads as tennis when
 * the block has not arrived yet (pre-match) or the Sport id is new.
 */
export const isTennisEvent = (event: PredictEvent): boolean =>
  event.sports?.sport.id === TENNIS_SPORT_ID ||
  event.sports?.game?.tennis !== undefined;

/** Tennis Players show their country flag; other sports show Team logos. */
export const getEventTeamLogoVariant = (
  event: PredictEvent,
): TeamLogoVariant => (isTennisEvent(event) ? 'flag' : 'logo');

/** One side's cell of one set on the scoreboard. */
export interface TennisSetCell {
  games: number;
  /** Tiebreak points shown as a superscript, when this side shows them. */
  tiebreak?: number;
  /** The side won this set. False while the set is in play. */
  won: boolean;
}

const opposite = (side: PredictTennisSide): PredictTennisSide =>
  side === 'home' ? 'away' : 'home';

const tiebreakOf = (
  set: PredictTennisSet,
  side: PredictTennisSide,
): number | undefined =>
  side === 'home' ? set.homeTiebreak : set.awayTiebreak;

const parseSetsWon = (value: string | undefined): number | undefined =>
  value !== undefined && /^\d+$/u.test(value) ? Number(value) : undefined;

/**
 * How many sets are finished: the sets won by both Players, from `score`.
 * Undefined when `score` is missing or not two whole numbers.
 */
const getFinishedSetCount = (game: PredictGame): number | undefined => {
  const home = parseSetsWon(game.score?.home);
  const away = parseSetsWon(game.score?.away);
  return home === undefined || away === undefined ? undefined : home + away;
};

/**
 * Whether a set is over. With `score`, the first sets-won-by-both sets are
 * over and the rest are not. This holds for a retirement, where the match ends
 * with the last set unfinished, and for short sets. Without `score`, every
 * set but the last is over, and the last is over when the games show a
 * finished six-game set (6 with a 2-game lead, or 7 after 5 or 6).
 */
const isSetOver = (
  set: PredictTennisSet,
  index: number,
  count: number,
  finishedSets: number | undefined,
): boolean => {
  if (finishedSets !== undefined) {
    return index < finishedSets;
  }
  if (index < count - 1) {
    return true;
  }
  const high = Math.max(set.home, set.away);
  const low = Math.min(set.home, set.away);
  return (high >= 6 && high - low >= 2) || (high === 7 && low >= 5);
};

/**
 * One side's cells of every set played. A set's tiebreak points sit on the
 * side that lost the set, as on a printed score (7-6⁴); while a tiebreak is
 * in play both sides show theirs.
 */
export const getTennisSetCells = (
  game: PredictGame,
  side: PredictTennisSide,
): TennisSetCell[] => {
  const sets = game.tennis?.sets ?? [];
  const finishedSets = getFinishedSetCount(game);
  return sets.map((set, index) => {
    const games = set[side];
    const opponentGames = set[opposite(side)];
    const over = isSetOver(set, index, sets.length, finishedSets);
    const won = over && games > opponentGames;
    const tiebreak = tiebreakOf(set, side);
    const showTiebreak = tiebreak !== undefined && games <= opponentGames;
    return {
      games,
      won,
      ...(showTiebreak ? { tiebreak } : {}),
    };
  });
};

/** The tournament and round, for the tag over the scoreboard. */
export const getTennisTournamentLabel = (
  event: PredictEvent,
): string | undefined => {
  const tennis = event.sports?.game?.tennis;
  // A blank tournament name falls back to the Competition.
  const tournament = [
    tennis?.tournamentName?.trim(),
    event.sports?.competition?.label.trim(),
  ].find((name) => name !== undefined && name.length > 0);
  const label = [tournament, tennis?.round?.trim()].filter(Boolean).join(' · ');
  return label.length > 0 ? label : undefined;
};
