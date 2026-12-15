import kalshiTennisMatch from '../../contracts/v1/fixtures/kalshi-tennis-match.json';
import { parsePredictEvent } from '../../contracts/v1/marketData';
import type { PredictEntityId, PredictEvent, PredictGame } from '../../types';
import {
  getEventTeamLogoVariant,
  getTennisSetCells,
  getTennisTournamentLabel,
  isTennisEvent,
} from './tennis';

const tennisEvent = parsePredictEvent(kalshiTennisMatch);
const tennisGame = tennisEvent.sports?.game as PredictGame;

const withGame = (overrides: Partial<PredictGame>): PredictGame => ({
  ...tennisGame,
  ...overrides,
});

const withSport = (sportId: string, game?: PredictGame): PredictEvent => ({
  ...tennisEvent,
  sports: {
    sport: { id: sportId as PredictEntityId, label: sportId },
    ...(game ? { game } : {}),
  },
});

describe('isTennisEvent', () => {
  it('reads the tennis Sport', () => {
    const { tennis, ...gameWithoutTennis } = tennisGame;

    expect(isTennisEvent(withSport('tennis', gameWithoutTennis))).toBe(true);
  });

  it('reads the tennis block when the Sport id is another', () => {
    expect(isTennisEvent(withSport('racket-sports', tennisGame))).toBe(true);
  });

  it('is false for another sport and for an Event without sports', () => {
    const { tennis, ...gameWithoutTennis } = tennisGame;

    expect(isTennisEvent(withSport('basketball', gameWithoutTennis))).toBe(
      false,
    );
    expect(isTennisEvent({ ...tennisEvent, sports: undefined })).toBe(false);
  });

  it('gives tennis Players flags and Teams logos', () => {
    const { tennis, ...gameWithoutTennis } = tennisGame;

    expect(getEventTeamLogoVariant(tennisEvent)).toBe('flag');
    expect(
      getEventTeamLogoVariant(withSport('basketball', gameWithoutTennis)),
    ).toBe('logo');
  });
});

describe('getTennisSetCells', () => {
  it('marks finished sets won and leaves the set in play unwon', () => {
    expect(getTennisSetCells(tennisGame, 'home')).toEqual([
      { games: 7, won: true },
      { games: 3, won: false },
      { games: 2, won: false },
    ]);
    expect(getTennisSetCells(tennisGame, 'away')).toEqual([
      { games: 6, won: false, tiebreak: 4 },
      { games: 6, won: true },
      { games: 1, won: false },
    ]);
  });

  it('shows both tiebreak scores while a tiebreak is in play', () => {
    const game = withGame({
      tennis: {
        sets: [{ home: 6, away: 6, homeTiebreak: 5, awayTiebreak: 4 }],
      },
    });

    expect(getTennisSetCells(game, 'home')).toEqual([
      { games: 6, won: false, tiebreak: 5 },
    ]);
    expect(getTennisSetCells(game, 'away')).toEqual([
      { games: 6, won: false, tiebreak: 4 },
    ]);
  });

  it('shows a tiebreak of 0 on the side that lost it', () => {
    const game = withGame({
      tennis: {
        sets: [{ home: 7, away: 6, homeTiebreak: 7, awayTiebreak: 0 }],
      },
    });

    expect(getTennisSetCells(game, 'away')).toEqual([
      { games: 6, won: false, tiebreak: 0 },
    ]);
  });

  it('shows every set of a five-set match', () => {
    const game = withGame({
      status: 'completed',
      tennis: {
        sets: [
          { home: 6, away: 4 },
          { home: 3, away: 6 },
          { home: 6, away: 7, homeTiebreak: 5, awayTiebreak: 7 },
          { home: 6, away: 2 },
          { home: 7, away: 5 },
        ],
      },
    });

    expect(getTennisSetCells(game, 'home')).toEqual([
      { games: 6, won: true },
      { games: 3, won: false },
      { games: 6, won: false, tiebreak: 5 },
      { games: 6, won: true },
      { games: 7, won: true },
    ]);
  });

  it('marks a finished last set won', () => {
    const game = withGame({ tennis: { sets: [{ home: 6, away: 3 }] } });

    expect(getTennisSetCells(game, 'home')).toEqual([{ games: 6, won: true }]);
  });

  it('marks the last set won when the match is over, even if retired', () => {
    const game = withGame({
      status: 'completed',
      tennis: {
        sets: [
          { home: 6, away: 4 },
          { home: 3, away: 1 },
        ],
      },
    });

    expect(getTennisSetCells(game, 'home').map(({ won }) => won)).toEqual([
      true,
      true,
    ]);
  });

  it('has no cells before the first set', () => {
    expect(getTennisSetCells(withGame({ tennis: undefined }), 'home')).toEqual(
      [],
    );
  });
});

describe('getTennisTournamentLabel', () => {
  it('joins the tournament and the round', () => {
    expect(getTennisTournamentLabel(tennisEvent)).toBe(
      'M25 Monastir · Quarterfinal',
    );
  });

  it('falls back to the Competition without a tournament name', () => {
    const event: PredictEvent = {
      ...tennisEvent,
      sports: {
        sport: { id: 'tennis' as PredictEntityId, label: 'Tennis' },
        competition: { id: 'itf' as PredictEntityId, label: 'ITF Men' },
        game: withGame({ tennis: { sets: [] } }),
      },
    };

    expect(getTennisTournamentLabel(event)).toBe('ITF Men');
  });

  it('is undefined without a tournament or Competition', () => {
    expect(
      getTennisTournamentLabel(
        withSport('tennis', withGame({ tennis: undefined })),
      ),
    ).toBeUndefined();
  });
});
