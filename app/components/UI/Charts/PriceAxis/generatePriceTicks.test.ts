import { generatePriceTicks } from './generatePriceTicks';

describe('generatePriceTicks', () => {
  it('returns round levels spanning a regular price range', () => {
    const result = generatePriceTicks(100, 120);

    expect(result.values).toEqual([100, 105, 110, 115, 120]);
    expect(result.step).toBe(5);
    expect(result.fractionDigits).toBe(0);
  });

  it('keeps every tick inside the domain', () => {
    const result = generatePriceTicks(66.12, 68.47);

    expect(result.values[0]).toBeGreaterThanOrEqual(66.12);
    expect(result.values.at(-1)).toBeLessThanOrEqual(68.47);
  });

  it('returns between four and six ticks for a typical intraday range', () => {
    const result = generatePriceTicks(1641.3, 1672.9);

    expect(result.values.length).toBeGreaterThanOrEqual(4);
    expect(result.values.length).toBeLessThanOrEqual(6);
  });

  it('returns three fraction digits for a zoomed stablecoin range', () => {
    const result = generatePriceTicks(0.986, 1.014);

    expect(result.values).toEqual([0.99, 0.995, 1, 1.005, 1.01]);
    expect(result.fractionDigits).toBe(3);
  });

  it('returns exact decimals without floating point drift', () => {
    const result = generatePriceTicks(0.1, 0.35);

    expect(result.values).toEqual([0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
  });

  it('returns ticks for a sub-cent token price', () => {
    const result = generatePriceTicks(0.00000341, 0.00000362);

    expect(result.values.length).toBeGreaterThanOrEqual(4);
    expect(result.values[0]).toBeCloseTo(0.00000345, 12);
    expect(result.fractionDigits).toBe(8);
  });

  it('returns ticks for a six-figure price', () => {
    const result = generatePriceTicks(118_250, 121_900);

    expect(result.values).toEqual([119_000, 120_000, 121_000]);
    expect(result.step).toBe(1000);
  });

  it('includes negative levels when the domain crosses zero', () => {
    const result = generatePriceTicks(-2, 3);

    expect(result.values).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it('returns the single value for a flat series', () => {
    const result = generatePriceTicks(5, 5);

    expect(result).toEqual({ values: [5], step: 0, fractionDigits: 0 });
  });

  it('respects a custom tick count range', () => {
    const result = generatePriceTicks(0, 100, { minCount: 3, maxCount: 3 });

    expect(result.values).toEqual([0, 50, 100]);
  });

  it.each([
    ['min is NaN', Number.NaN, 1],
    ['max is Infinity', 0, Number.POSITIVE_INFINITY],
    ['max is below min', 10, 1],
  ])('returns no ticks when %s', (_, min, max) => {
    const result = generatePriceTicks(min, max);

    expect(result.values).toEqual([]);
  });
});
