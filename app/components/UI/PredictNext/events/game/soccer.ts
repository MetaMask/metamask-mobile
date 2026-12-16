import { strings } from '../../../../../../locales/i18n';
import type { PredictEvent, PredictGame } from '../../types';

/** The Sport id the Predict API gives soccer Games. */
export const SOCCER_SPORT_ID = 'soccer';

/** Whether an Event is a soccer match, from its Sport. */
export const isSoccerEvent = (event: PredictEvent): boolean =>
  event.sports?.sport.id === SOCCER_SPORT_ID;

/** `15`, `90+4`. */
const BARE_MINUTE = /^\d+(\+\d+)?$/u;
/** `15:42`, `90+4:12`: the match clock, read as its minute. */
const MINUTE_AND_SECONDS = /^(\d+(?:\+\d+)?):\d{2}$/u;

const stripLeadingZeros = (minute: string): string =>
  minute.replace(/^0+(?=\d)/u, '');

/**
 * A soccer match clock as its minute: `15` and `15:42` read `15'`, stoppage
 * time `90+4` and `90+4:12` read `90+4'`. A clock already in minutes, or in a
 * form this does not know, is kept as the Venue sent it.
 */
export const formatSoccerClock = (clock: string): string => {
  const text = clock.trim();
  const minuteAndSeconds = MINUTE_AND_SECONDS.exec(text);
  if (minuteAndSeconds) {
    return `${stripLeadingZeros(minuteAndSeconds[1])}'`;
  }
  return BARE_MINUTE.test(text) ? `${stripLeadingZeros(text)}'` : text;
};

const HALF_TIME_PERIODS: ReadonlySet<string> = new Set([
  'HT',
  'HALF',
  'HALFTIME',
]);
const FULL_TIME_PERIODS: ReadonlySet<string> = new Set(['FT', 'FULLTIME']);

const normalizePeriodCode = (period: string): string =>
  period.toUpperCase().replace(/[\s-]/gu, '');

/** The value without surrounding space, or undefined when blank. */
const trimmed = (value?: string): string | undefined => {
  const text = value?.trim();
  return text === undefined || text.length === 0 ? undefined : text;
};

/**
 * The live parts of a Game's status line, in reading order. Soccer reads the
 * minute before the half (`15'`, `1H`), and shows the minute only while the
 * match is in progress, since a suspended match keeps its last clock.
 * Half-time drops any stopped clock and spells out "Half-time". Full time
 * drops the stopped clock and keeps `FT` while the status still reads live;
 * once the status reads Final it drops `FT` too. Other sports read the period
 * before the clock (`Q4`, `12:22`). Empty parts are dropped.
 */
export const getGameLiveParts = (
  event: PredictEvent,
  game: PredictGame,
): string[] => {
  const period = trimmed(game.period);
  const clock = trimmed(game.clock);
  if (!isSoccerEvent(event)) {
    return [period, clock].filter((part): part is string => Boolean(part));
  }
  if (period !== undefined) {
    const code = normalizePeriodCode(period);
    if (HALF_TIME_PERIODS.has(code)) {
      return [strings('predict_next.event.soccer_period.half_time')];
    }
    if (FULL_TIME_PERIODS.has(code)) {
      return game.status === 'in_progress' ? [period] : [];
    }
  }
  const minute =
    game.status === 'in_progress' && clock !== undefined
      ? formatSoccerClock(clock)
      : undefined;
  return [minute, period].filter((part): part is string => Boolean(part));
};
