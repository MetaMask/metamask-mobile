import I18n from '../../../../../locales/i18n';
import {
  formatEpicHuntGaugeDisplay,
  getAveragePullsPerEpic,
} from '#app/components/UI/Collectibles/utils/epicOdds';

describe('getAveragePullsPerEpic', () => {
  it.each([
    [0.01, 100],
    [0.0275, 37],
    [0.015, 67],
    [0.1, 10],
  ])('rounds 1 / %d up to %d', (epicOdds, average) => {
    expect(getAveragePullsPerEpic(epicOdds)).toBe(average);
  });
});

describe('formatEpicHuntGaugeDisplay', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it.each([
    [-6, '-6'],
    [0, '0'],
    [12, '+12'],
  ])('formats %d as %s', (pullsOver, expected) => {
    I18n.locale = 'en';

    const result = formatEpicHuntGaugeDisplay(pullsOver);

    expect(result).toBe(expected);
  });

  it('formats the number using the current locale', () => {
    I18n.locale = 'de';

    const result = formatEpicHuntGaugeDisplay(12345);

    expect(result).toBe('+12.345');
  });
});
