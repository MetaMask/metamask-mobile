import { Platform } from 'react-native';
import {
  accelerationToPitch,
  accelerationToRoll,
} from '../hooks/useDeviceOrientation';
import {
  isSimulatedTiltEnabled,
  simulatedAccelerometer,
  simulatedTiltReading,
} from './simulatedTilt';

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

describe('simulatedAccelerometer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('emits readings on a timer', () => {
    const next = jest.fn();
    simulatedAccelerometer.subscribe({ next });

    jest.advanceTimersByTime(1000);

    expect(next.mock.calls.length).toBeGreaterThanOrEqual(50);
  });

  it('sways through a roll in both directions over one period', () => {
    const next = jest.fn();
    simulatedAccelerometer.subscribe({ next });

    jest.advanceTimersByTime(6000);

    const rolls = next.mock.calls.map(([sample]) => {
      const { x, y, z } = sample;
      return accelerationToRoll(x, y, z);
    });
    expect(Math.max(...rolls)).toBeGreaterThan(0.05);
    expect(Math.min(...rolls)).toBeLessThan(-0.05);
  });

  it('emits readings in the platform sign convention', () => {
    const next = jest.fn();
    simulatedAccelerometer.subscribe({ next });
    const sign = Platform.OS === 'ios' ? -1 : 1;

    jest.advanceTimersByTime(20);

    expect(Math.sign(next.mock.calls[0][0].y)).toBe(sign);
  });

  it('stops emitting after unsubscribe', () => {
    const next = jest.fn();
    const subscription = simulatedAccelerometer.subscribe({ next });
    jest.advanceTimersByTime(500);

    subscription.unsubscribe();
    next.mockClear();
    jest.advanceTimersByTime(3000);

    expect(next).not.toHaveBeenCalled();
  });
});
