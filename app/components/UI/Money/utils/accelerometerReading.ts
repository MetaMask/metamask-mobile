import type { Platform } from 'react-native';

export interface Acceleration {
  x: number;
  y: number;
  z: number;
}

/**
 * The part of the `react-native-sensors` accelerometer that
 * `useDeviceOrientation` uses, so a different source (such as a simulated one)
 * can be passed in.
 */
export interface AccelerometerSource {
  subscribe: (observer: {
    next: (sample: Acceleration) => void;
    error?: (error: unknown) => void;
  }) => { unsubscribe: () => void };
}

/**
 * Normalizes a raw accelerometer reading so the axis pointing up reads
 * positive, whichever platform produced it. Pure so it can be unit-tested
 * directly.
 *
 * `react-native-sensors` forwards raw platform values, and the platforms
 * disagree on sign: CoreMotion reports gravity as a negative vector (a flat
 * device reads z = -1, in g) while Android reports proper acceleration
 * (z = +9.81, in m/s²). Left unhandled, every axis is mirrored between the two.
 * Magnitude differences need no handling — every reading below is consumed by
 * an atan2 or a ratio.
 */
export function normalizeReading(
  sample: Acceleration,
  os: typeof Platform.OS,
): Acceleration {
  const sign = os === 'ios' ? -1 : 1;
  return { x: sample.x * sign, y: sample.y * sign, z: sample.z * sign };
}
