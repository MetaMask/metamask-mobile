import { strings } from '../../../../../locales/i18n';

// Numbered price badges from Replit. Pack names/artwork are explicit constants.
// These prices classify the numbered tier badge only; they never select a name or image.
const PACK_TIER_PRICES: readonly number[] = [
  25, 50, 75, 100, 250, 500, 1000, 2500, 5000,
];

/** Numbered position in the approved price ladder; specialty prices stay untiered. */
export function packTierNumber(price: number): number | undefined {
  const index = PACK_TIER_PRICES.indexOf(price);
  return index < 0 ? undefined : index + 1;
}

/** Replit hero labels omit the category already displayed immediately above.
 * Only curated artwork names are shortened; unknown API titles stay intact.
 */
export function packHeroTitle(
  artworkName: string | undefined,
  apiName: string,
  category?: string | null,
): string {
  if (!artworkName) return apiName;
  const tier = artworkName
    .replace(category ?? '', '')
    .replace(/\bpack\b/gi, '')
    .trim();
  return tier
    ? strings('collectibles_discovery.tier_pack', { tier })
    : artworkName;
}
