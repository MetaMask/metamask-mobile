import { strings } from '../../../../../../locales/i18n';
import type {
  PredictEntityId,
  PredictEvent,
  PredictGame,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { formatSoccerClock, getGameLiveParts, isSoccerEvent } from './soccer';

const game: PredictGame = {
  status: 'in_progress',
  teamOrder: 'home_first',
  homeTeam: { name: 'Arsenal', abbreviation: 'ARS' },
  awayTeam: { name: 'Chelsea', abbreviation: 'CHE' },
  score: { home: '1', away: '0' },
  period: '1H',
  clock: '15',
  observedAt: '2027-01-23T15:16:02Z' as PredictTimestamp,
};

const createEvent = (sportId: string): PredictEvent => ({
  venueId: 'kalshi' as PredictVenueId,
  id: 'KXEPLGAME-27JAN23ARSCHE' as PredictEntityId,
  title: 'Arsenal vs Chelsea',
  sports: {
    sport: { id: sportId as PredictEntityId, label: sportId },
    game,
  },
  markets: [],
});

const soccer = createEvent('soccer');

describe('isSoccerEvent', () => {
  it('reads soccer from the Sport id', () => {
    expect(isSoccerEvent(soccer)).toBe(true);
    expect(isSoccerEvent(createEvent('basketball'))).toBe(false);
  });

  it('is false for an Event without Sports metadata', () => {
    expect(isSoccerEvent({ ...soccer, sports: undefined })).toBe(false);
  });
});

describe('formatSoccerClock', () => {
  it.each([
    ['15', "15'"],
    [' 15 ', "15'"],
    ['15:42', "15'"],
    ['05:12', "5'"],
    ['00:30', "0'"],
    ['90+4', "90+4'"],
    ['90+4:12', "90+4'"],
    ["45'", "45'"],
    ['ET', 'ET'],
  ])('formats %p as %p', (clock, expected) => {
    expect(formatSoccerClock(clock)).toBe(expected);
  });
});

describe('getGameLiveParts', () => {
  it('reads the soccer minute before the half', () => {
    expect(getGameLiveParts(soccer, game)).toEqual(["15'", '1H']);
  });

  it.each([
    ['without a clock', undefined],
    ['with a stopped clock', '45:00'],
  ])('spells out half-time %s', (_, clock) => {
    expect(getGameLiveParts(soccer, { ...game, period: 'HT', clock })).toEqual([
      strings('predict_next.event.soccer_period.half_time'),
    ]);
  });

  it.each([
    ['without a clock', undefined],
    ['with a stopped clock', '90:00'],
  ])('drops full time %s, which the Final status already says', (_, clock) => {
    expect(
      getGameLiveParts(soccer, {
        ...game,
        status: 'completed',
        period: 'FT',
        clock,
      }),
    ).toEqual([]);
  });

  it.each([
    ['without a clock', undefined],
    ['with a stopped clock', '90:00'],
  ])('keeps full time %s while the status still reads live', (_, clock) => {
    expect(getGameLiveParts(soccer, { ...game, period: 'FT', clock })).toEqual([
      'FT',
    ]);
  });

  it('drops the last minute of a suspended match, keeping the half', () => {
    expect(
      getGameLiveParts(soccer, {
        ...game,
        status: 'suspended',
        period: '2H',
        clock: '67',
      }),
    ).toEqual(['2H']);
  });

  it('keeps the period before the clock for other sports', () => {
    const basketball = createEvent('basketball');

    expect(
      getGameLiveParts(basketball, { ...game, period: 'Q4', clock: '12:22' }),
    ).toEqual(['Q4', '12:22']);
  });

  it('drops blank parts', () => {
    expect(
      getGameLiveParts(soccer, { ...game, period: ' ', clock: undefined }),
    ).toEqual([]);
  });
});
