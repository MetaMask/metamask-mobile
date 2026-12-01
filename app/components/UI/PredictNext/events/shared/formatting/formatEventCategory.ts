import { strings } from '../../../../../../../locales/i18n';

const KNOWN_CATEGORY_KEYS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    sports: 'predict_next.event.categories.sports',
    politics: 'predict_next.event.categories.politics',
    financials: 'predict_next.event.categories.financials',
    entertainment: 'predict_next.event.categories.entertainment',
    'science-and-technology':
      'predict_next.event.categories.science_and_technology',
    crypto: 'predict_next.event.categories.crypto',
    culture: 'predict_next.event.categories.culture',
    finance: 'predict_next.event.categories.finance',
    tech: 'predict_next.event.categories.tech',
    economics: 'predict_next.event.categories.economics',
  }),
);

/** Formats an unknown category slug (`climate-and-weather` -> `Climate and weather`). */
const formatFallbackCategory = (category: string): string | undefined => {
  const words = category
    .split(/[-_\s]+/)
    .filter((word) => word.length > 0)
    .join(' ');
  if (words.length === 0) {
    return undefined;
  }
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Formats an Event's canonical `category` ID for display, returning `undefined`
 * when absent or blank. Known category IDs resolve through localized copy, and
 * unknown kebab-case slugs fall back to sentence-cased words.
 */
export const formatEventCategory = (category?: string): string | undefined => {
  const trimmed = category?.trim();
  if (!trimmed) {
    return undefined;
  }

  const key = KNOWN_CATEGORY_KEYS.get(trimmed.toLowerCase());
  return key === undefined ? formatFallbackCategory(trimmed) : strings(key);
};
