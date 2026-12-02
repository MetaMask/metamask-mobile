import { strings } from '../../../../../../../locales/i18n';
import { formatEventCategory } from './formatEventCategory';

jest.mock('../../../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => `[translated:${key}]`),
}));

describe('formatEventCategory', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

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
  ])('translates the known category ID %s', (categoryId, translationKey) => {
    const result = formatEventCategory(categoryId);

    expect(strings).toHaveBeenCalledWith(translationKey);
    expect(result).toBe(`[translated:${translationKey}]`);
  });

  it.each([
    ['Politics', 'predict_next.event.categories.politics'],
    [
      '  SCIENCE-AND-TECHNOLOGY  ',
      'predict_next.event.categories.science_and_technology',
    ],
    [
      'Science and Technology',
      'predict_next.event.categories.science_and_technology',
    ],
    [
      'science_and_technology',
      'predict_next.event.categories.science_and_technology',
    ],
  ])(
    'normalizes casing, whitespace, and separators for known category %p',
    (input, translationKey) => {
      const result = formatEventCategory(input);

      expect(strings).toHaveBeenCalledWith(translationKey);
      expect(result).toBe(`[translated:${translationKey}]`);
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

      expect(strings).not.toHaveBeenCalled();
      expect(result).toBe(expected);
    },
  );

  it('does not treat inherited object keys as known', () => {
    const result = formatEventCategory('constructor');

    expect(strings).not.toHaveBeenCalled();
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
