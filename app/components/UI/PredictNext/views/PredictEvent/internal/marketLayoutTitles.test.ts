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

describe('getMarketLayoutPeriodTitle', () => {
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

  it('titles an unknown period key from itself, first letter only', () => {
    expect(getMarketLayoutPeriodTitle('1st_period')).toBe('1st period');
  });
});
