import { Platform } from 'react-native';
import {
  normalizeReading,
  type Acceleration,
  type AccelerometerSource,
} from './accelerometerReading';

const DEG = Math.PI / 180;
// Simulated posture: held at a reading angle, swaying through a deliberate
// roll and a smaller pitch on unrelated periods so the path never repeats
// exactly.
const SIMULATED_HOLD_PITCH = 45 * DEG;
const SIMULATED_ROLL_AMPLITUDE = 20 * DEG;
const SIMULATED_PITCH_AMPLITUDE = 10 * DEG;
const SIMULATED_ROLL_PERIOD_SECONDS = 6;
const SIMULATED_PITCH_PERIOD_SECONDS = 9;
const SIMULATED_SAMPLE_HZ = 60;

/**
 * Whether tilt surfaces should read a simulated accelerometer instead of the
 * device sensor. The iOS Simulator has no motion sensors, so without this no
 * tilt surface can be exercised there. Development builds only; export
 * `MM_MONEY_SIMULATE_DEVICE_TILT=true` and restart Metro with a clean cache.
 */
export function isSimulatedTiltEnabled(): boolean {
  return __DEV__ && process.env.MM_MONEY_SIMULATE_DEVICE_TILT === 'true';
}

/**
 * Normalized gravity vector (up reads positive) for the simulated posture at
 * `seconds` into the simulation.
 */
export function simulatedTiltReading(seconds: number): Acceleration {
  const roll =
    SIMULATED_ROLL_AMPLITUDE *
    Math.sin((2 * Math.PI * seconds) / SIMULATED_ROLL_PERIOD_SECONDS);
  const pitch =
    SIMULATED_HOLD_PITCH +
    SIMULATED_PITCH_AMPLITUDE *
      Math.sin((2 * Math.PI * seconds) / SIMULATED_PITCH_PERIOD_SECONDS);
  return {
    x: Math.cos(pitch) * Math.sin(roll),
    y: Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(roll),
  };
}

/**
 * An accelerometer that sways on a timer. Each reading arrives in the same
 * platform convention a real one does, so it goes through the same
 * normalization. The timer is cleared on unsubscribe.
 */
export const simulatedAccelerometer: AccelerometerSource = {
  subscribe: ({ next }) => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const seconds = (Date.now() - startedAt) / 1000;
      next(normalizeReading(simulatedTiltReading(seconds), Platform.OS));
    }, 1000 / SIMULATED_SAMPLE_HZ);
    return { unsubscribe: () => clearInterval(timer) };
  },
};
