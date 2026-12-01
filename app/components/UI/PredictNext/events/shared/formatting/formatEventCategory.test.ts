import { strings } from '../../../../../../../locales/i18n';
import { formatEventCategory } from './formatEventCategory';

describe('formatEventCategory', () => {
  it.each([
    ['sports', 'predict_next.event.categories.sports'],
    ['politics', 'predict_next.event.categories.politics'],
    ['financials', 'predict_next.event.categories.financials'],
    ['entertainment', 'predict_next.event.categories.entertainment'],
    [
      'science-and-technology',
      'predict_next.event.categories.science_and_technology',
    ],
    ['crypto', 'predict_next.event.categories.crypto'],
    ['culture', 'predict_next.event.categories.culture'],
    ['finance', 'predict_next.event.categories.finance'],
    ['tech', 'predict_next.event.categories.tech'],
    ['economics', 'predict_next.event.categories.economics'],
  ])('translates the known category ID %s', (categoryId, translationKey) => {
    const result = formatEventCategory(categoryId);

    expect(result).toBe(strings(translationKey));
  });

  it.each([
    ['Politics', 'predict_next.event.categories.politics'],
    [
      '  SCIENCE-AND-TECHNOLOGY  ',
      'predict_next.event.categories.science_and_technology',
    ],
  ])(
    'normalizes casing and whitespace for known category %p',
    (input, translationKey) => {
      const result = formatEventCategory(input);

      expect(result).toBe(strings(translationKey));
    },
  );

  it.each([
    ['climate-and-weather', 'Climate and weather'],
    ['world', 'World'],
    ['--custom--topic-', 'Custom topic'],
    ['Senate', 'Senate'],
    ['World News', 'World News'],
  ])(
    'formats unknown category %p as sentence-cased words',
    (input, expected) => {
      const result = formatEventCategory(input);

      expect(result).toBe(expected);
    },
  );

  it('does not treat inherited object keys as known', () => {
    const result = formatEventCategory('constructor');

    expect(result).toBe('Constructor');
  });

  it.each([undefined, '', '   ', '---', ' - _ '])(
    'returns undefined for absent or blank category %p',
    (input) => {
      const result = formatEventCategory(input);

      expect(result).toBeUndefined();
    },
  );
});
