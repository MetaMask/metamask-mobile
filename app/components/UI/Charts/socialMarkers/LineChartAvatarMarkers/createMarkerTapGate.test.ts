import { LINE_MARKER_TAP_TOLERANCE_PX } from '../constants';
import { createMarkerTapGate } from './createMarkerTapGate';

const onFace = (x: number) => (x < 50 ? ['m1', 'm2'] : null);

describe('createMarkerTapGate', () => {
  it('does not hold touches that start off a face', () => {
    const gate = createMarkerTapGate(onFace);

    expect(gate.start(100, 0)).toBe(false);
    expect(gate.move(100, 0)).toBe(false);
    expect(gate.end()).toBeNull();
  });

  it('reports a tap when the finger stays within the tolerance', () => {
    const gate = createMarkerTapGate(onFace);

    expect(gate.start(10, 10)).toBe(true);
    expect(gate.move(10 + LINE_MARKER_TAP_TOLERANCE_PX, 10)).toBe(true);
    expect(gate.end()).toEqual(['m1', 'm2']);
  });

  it('turns into a scrub once the finger moves past the tolerance', () => {
    const gate = createMarkerTapGate(onFace);

    gate.start(10, 10);

    expect(gate.move(10 + LINE_MARKER_TAP_TOLERANCE_PX + 1, 10)).toBe(false);
    expect(gate.move(10, 10)).toBe(false);
    expect(gate.end()).toBeNull();
  });

  it('ignores a hit with no ids', () => {
    const gate = createMarkerTapGate(() => []);

    expect(gate.start(10, 10)).toBe(false);
  });

  it('clears after release', () => {
    const gate = createMarkerTapGate(onFace);
    gate.start(10, 10);
    gate.end();

    expect(gate.end()).toBeNull();
  });
});
