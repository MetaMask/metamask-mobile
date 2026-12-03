import {
  accelerationToPitch,
  accelerationToRoll,
} from '../hooks/useDeviceOrientation';
import { isSimulatedTiltEnabled, simulatedTiltReading } from './simulatedTilt';

const DEG = Math.PI / 180;

describe('isSimulatedTiltEnabled', () => {
  it('is disabled by default', () => {
    expect(isSimulatedTiltEnabled()).toBe(false);
  });
});

describe('simulatedTiltReading', () => {
  it('starts at the held reading angle with no roll', () => {
    const { x, y, z } = simulatedTiltReading(0);

    expect(accelerationToRoll(x, y, z)).toBeCloseTo(0);
    expect(accelerationToPitch(x, y, z)).toBeCloseTo(45 * DEG);
  });

  it('rolls one way and then the other within one sway', () => {
    const first = simulatedTiltReading(1.5);
    const second = simulatedTiltReading(4.5);

    expect(accelerationToRoll(first.x, first.y, first.z)).toBeGreaterThan(0);
    expect(accelerationToRoll(second.x, second.y, second.z)).toBeLessThan(0);
  });

  it('returns a unit gravity vector', () => {
    const { x, y, z } = simulatedTiltReading(2.3);

    expect(Math.hypot(x, y, z)).toBeCloseTo(1);
  });
});
