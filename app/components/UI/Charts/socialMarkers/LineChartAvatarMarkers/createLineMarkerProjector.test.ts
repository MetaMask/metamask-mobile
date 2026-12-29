import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import { createLineMarkerProjector } from './createLineMarkerProjector';

const prices: TokenPrice[] = [
  ['1000', 10],
  ['2000', 20],
  ['4000', 40],
];
const identity = (v: number) => v;

describe('createLineMarkerProjector', () => {
  it('returns null for an empty series', () => {
    expect(
      createLineMarkerProjector([], identity, identity, true)(1000),
    ).toBeNull();
  });

  it('returns null before the first point and for invalid times', () => {
    const project = createLineMarkerProjector(prices, identity, identity, true);

    expect(project(999)).toBeNull();
    expect(project(Number.NaN)).toBeNull();
  });

  it('interpolates the price on a time-based axis', () => {
    const project = createLineMarkerProjector(prices, identity, identity, true);

    expect(project(1500)).toEqual({ x: 1500, y: 15 });
    expect(project(3000)).toEqual({ x: 3000, y: 30 });
  });

  it('uses a fractional point index on an index-based axis', () => {
    const project = createLineMarkerProjector(
      prices,
      identity,
      identity,
      false,
    );

    expect(project(3000)).toEqual({ x: 1.5, y: 30 });
  });

  it('snaps trades after the last point to it', () => {
    const timeBased = createLineMarkerProjector(
      prices,
      identity,
      identity,
      true,
    );
    const indexBased = createLineMarkerProjector(
      prices,
      identity,
      identity,
      false,
    );

    expect(timeBased(9000)).toEqual({ x: 4000, y: 40 });
    expect(indexBased(9000)).toEqual({ x: 2, y: 40 });
  });

  it('maps through the chart scales', () => {
    const project = createLineMarkerProjector(
      prices,
      (v) => v / 10,
      (v) => 200 - v,
      true,
    );

    expect(project(2000)).toEqual({ x: 200, y: 180 });
  });
});
