import { buildWindowChart, type WindowChartInput } from './windowChart';

const input = (
  overrides: Partial<WindowChartInput> = {},
): WindowChartInput => ({
  values: [10, 20, 30],
  target: 20,
  width: 200,
  height: 100,
  paddingY: 10,
  paddingRight: 20,
  ...overrides,
});

describe('buildWindowChart', () => {
  it('draws a straight line by point index, from the left edge to the padded right edge', () => {
    const { path, end } = buildWindowChart(input());

    // The domain is 10..30 plus 10% on each side: 8..32, so 10 sits low and 30 high.
    expect(path).toBe('M0.0 83.3 L90.0 50.0 L180.0 16.7');
    expect(end?.x).toBe(180);
    expect(end?.y).toBeCloseTo(16.67, 1);
    expect(path).not.toContain('C');
  });

  it('puts the target line at the target value inside the same domain', () => {
    const { targetY } = buildWindowChart(input({ target: 20 }));

    expect(targetY).toBe(50);
  });

  it('widens the domain to hold a target outside the data', () => {
    const { targetY, end } = buildWindowChart(
      input({ values: [10, 11], target: 30 }),
    );

    expect(targetY).toBeLessThan(end?.y ?? 0);
    expect(targetY).toBeGreaterThanOrEqual(10);
  });

  it('keeps the line off the top and bottom edges', () => {
    const { end, path } = buildWindowChart(
      input({ values: [0, 100], target: 50 }),
    );
    const ys = path
      .split(' ')
      .filter((_, index) => index % 2 === 1)
      .map(Number);

    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(90);
    expect(end?.y).toBeGreaterThanOrEqual(10);
  });

  it('returns nothing for no points and no target', () => {
    expect(buildWindowChart(input({ values: [], target: undefined }))).toEqual({
      path: '',
      end: undefined,
      targetY: undefined,
    });
  });

  it('returns only the target line for no points', () => {
    const result = buildWindowChart(input({ values: [], target: 20 }));

    expect(result.path).toBe('');
    expect(result.end).toBeUndefined();
    expect(result.targetY).toBeDefined();
  });

  it('returns only the end dot, at the right end, for one point', () => {
    const { path, end } = buildWindowChart(input({ values: [15], target: 15 }));

    expect(path).toBe('');
    expect(end).toEqual({ x: 180, y: 50 });
  });

  it('draws no target line while the price to beat is not set', () => {
    const { targetY, path } = buildWindowChart(input({ target: undefined }));

    expect(targetY).toBeUndefined();
    expect(path).not.toBe('');
  });

  it('skips values that are not numbers', () => {
    const { path } = buildWindowChart(input({ values: [10, Number.NaN, 30] }));

    expect(path.split('L')).toHaveLength(2);
  });

  it('survives a flat series and an unmeasured chart', () => {
    expect(
      buildWindowChart(input({ values: [5, 5, 5], target: 5 })).path,
    ).toMatch(/^M0.0 50.0 L90.0 50.0 L180.0 50.0$/);
    expect(buildWindowChart(input({ width: 0 }))).toEqual({
      path: '',
      end: undefined,
      targetY: undefined,
    });
  });
});
