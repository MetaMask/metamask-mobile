export const priceLimits = { lower: 100, upper: 500 };
export const priceRanges = ['all', 'under', 'between', 'over'] as const;

export type PriceRange = (typeof priceRanges)[number];

export function isInPriceRange(price: number | null, range: PriceRange) {
  const { lower, upper } = priceLimits;

  return (
    range === 'all' ||
    (price !== null &&
      ((range === 'under' && price < lower) ||
        (range === 'between' && price >= lower && price <= upper) ||
        (range === 'over' && price > upper)))
  );
}
