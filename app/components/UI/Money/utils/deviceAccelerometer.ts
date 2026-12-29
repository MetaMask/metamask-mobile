import { accelerometer } from 'react-native-sensors';
import type { AccelerometerSource } from './accelerometerReading';
import {
  isSimulatedTiltEnabled,
  simulatedAccelerometer,
} from './simulatedTilt';

/**
 * The accelerometer `useDeviceOrientation` reads unless a caller passes its
 * own: the device sensor, or the simulated one when the simulation is on.
 */
export const deviceAccelerometer: AccelerometerSource = isSimulatedTiltEnabled()
  ? simulatedAccelerometer
  : accelerometer;
