import {
  getSlabCornerRadius,
  getSlabEdgeSpecs,
  getSlabLayoutFromViewport,
  getSlabThickness,
} from './slabDimensions';

describe('slabDimensions', () => {
  it('derives thickness and corner radius from slab width (GAC-167)', () => {
    expect(getSlabThickness(262)).toBe(20);
    expect(getSlabCornerRadius(262)).toBeCloseTo(7.86, 1);
  });

  it('lays out slab size from the viewport', () => {
    const { slabWidth, slabHeight } = getSlabLayoutFromViewport(393, 852);
    expect(slabHeight).toBeLessThanOrEqual(360);
    expect(slabWidth).toBeCloseTo(slabHeight / 1.692, 1);
  });

  it('builds straight edges and eight corner facets', () => {
    const width = 262;
    const height = width * 1.692;
    const radius = getSlabCornerRadius(width);
    const specs = getSlabEdgeSpecs(width, height, radius);
    expect(specs).toHaveLength(12);
    expect(specs.map((spec) => spec.key)).toEqual([
      'right',
      'bottom',
      'left',
      'top',
      'br-a',
      'br-b',
      'bl-a',
      'bl-b',
      'tl-a',
      'tl-b',
      'tr-a',
      'tr-b',
    ]);
  });
});
