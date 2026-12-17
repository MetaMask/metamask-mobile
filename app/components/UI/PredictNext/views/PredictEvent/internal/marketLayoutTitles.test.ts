import { strings } from '../../../../../../../locales/i18n';
import {
  getMarketLayoutPeriodTitle,
  getMarketLayoutTitle,
} from './marketLayoutTitles';

describe('getMarketLayoutTitle', () => {
  it.each([
    ['game_lines', 'predict_next.event.game_lines'],
    ['outcomes', 'predict_next.event.outcomes'],
    ['markets', 'predict_next.event.market_layout.markets'],
    ['moneyline', 'predict_next.event.market_layout.moneyline'],
    ['total_points', 'predict_next.event.market_layout.total_points'],
    ['team_total', 'predict_next.event.market_layout.team_total'],
    ['first_half', 'predict_next.event.market_layout.first_half'],
    ['q4', 'predict_next.event.market_layout.q4'],
    ['player_props', 'predict_next.event.market_layout.player_props'],
    ['anytime_touchdown', 'predict_next.event.market_layout.anytime_touchdown'],
    ['passing_yards', 'predict_next.event.market_layout.passing_yards'],
    ['match_lines', 'predict_next.event.market_layout.match_lines'],
    ['sets', 'predict_next.event.market_layout.sets'],
    ['games', 'predict_next.event.market_layout.games'],
    ['match_winner', 'predict_next.event.market_layout.match_winner'],
  ])('translates the known key %s', (key, titleId) => {
    expect(getMarketLayoutTitle(key)).toBe(strings(titleId));
  });

  it.each([
    ['player_points', 'Player points'],
    ['overtime', 'Overtime'],
    ['__double__underscore_', 'Double underscore'],
    ['', ''],
  ])('titles the unknown key %p from itself', (key, title) => {
    expect(getMarketLayoutTitle(key)).toBe(title);
  });

  it('does not treat inherited object keys as known', () => {
    expect(getMarketLayoutTitle('constructor')).toBe('Constructor');
  });
});

describe('getMarketLayoutTitle for soccer', () => {
  it.each([
    ['moneyline', 'predict_next.event.market_layout.soccer.match_result'],
    ['total_points', 'predict_next.event.market_layout.soccer.total_goals'],
    ['spread', 'predict_next.event.market_layout.soccer.goal_spread'],
    [
      'both_teams_to_score',
      'predict_next.event.market_layout.soccer.both_teams_to_score',
    ],
    ['btts', 'predict_next.event.market_layout.soccer.both_teams_to_score'],
    ['regulation', 'predict_next.event.market_layout.soccer.regulation'],
  ])('names the soccer key %s its own way', (key, titleId) => {
    expect(getMarketLayoutTitle(key, 'soccer')).toBe(strings(titleId));
  });

  it('falls back to the shared title for a key soccer does not rename', () => {
    expect(getMarketLayoutTitle('game_lines', 'soccer')).toBe(
      strings('predict_next.event.game_lines'),
    );
  });

  it('keeps the shared title for other sports', () => {
    expect(getMarketLayoutTitle('moneyline', 'basketball')).toBe(
      strings('predict_next.event.market_layout.moneyline'),
    );
  });
});

describe('getMarketLayoutPeriodTitle', () => {
  // Covers every `KalshiGamePeriod` the Predict API emits today.
  it.each([
    ['full_game', 'Full Game'],
    ['first_half', '1st Half'],
    ['second_half', '2nd Half'],
    ['q1', '1st Quarter'],
    ['q2', '2nd Quarter'],
    ['q3', '3rd Quarter'],
    ['q4', '4th Quarter'],
  ])('titles the period %s as %p', (key, title) => {
    expect(getMarketLayoutPeriodTitle(key)).toBe(title);
  });

  it('titles a period without a subgroup as the full game', () => {
    expect(getMarketLayoutPeriodTitle(undefined)).toBe('Full Game');
  });

  // Predict API emits only the seven `KalshiGamePeriod` keys above today;
  // genuinely unknown keys keep the `titleFromKey` fallback unchanged.
  it('titles an unknown period key the backend does not emit today from itself, first letter only', () => {
    expect(getMarketLayoutPeriodTitle('1st_period')).toBe('1st period');
  });

  it('titles a soccer period by the Sport', () => {
    expect(getMarketLayoutPeriodTitle('regulation', 'soccer')).toBe(
      strings('predict_next.event.market_layout.soccer.regulation'),
    );
  });

  it('titles a keyed period like any layout key', () => {
    expect(getMarketLayoutPeriodTitle('second_half')).toBe(
      strings('predict_next.event.market_layout.second_half'),
    );
  });
});
