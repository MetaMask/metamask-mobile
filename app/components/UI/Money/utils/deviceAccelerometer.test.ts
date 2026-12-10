const mockDeviceSensor = { subscribe: jest.fn() };
jest.mock('react-native-sensors', () => ({
  accelerometer: mockDeviceSensor,
}));

const mockIsSimulatedTiltEnabled = jest.fn();
jest.mock('./simulatedTilt', () => ({
  isSimulatedTiltEnabled: () => mockIsSimulatedTiltEnabled(),
  simulatedAccelerometer: { subscribe: jest.fn() },
}));

const loadDeviceAccelerometer = () => {
  let loaded: typeof import('./deviceAccelerometer') | undefined;
  jest.isolateModules(() => {
    loaded = jest.requireActual<typeof import('./deviceAccelerometer')>(
      './deviceAccelerometer',
    );
  });
  return loaded?.deviceAccelerometer;
};

describe('deviceAccelerometer', () => {
  it('is the device sensor when the simulation is off', () => {
    mockIsSimulatedTiltEnabled.mockReturnValue(false);

    expect(loadDeviceAccelerometer()).toBe(mockDeviceSensor);
  });

  it('is the simulated accelerometer when the simulation is on', () => {
    mockIsSimulatedTiltEnabled.mockReturnValue(true);
    const { simulatedAccelerometer } = jest.requireMock('./simulatedTilt');

    expect(loadDeviceAccelerometer()).toBe(simulatedAccelerometer);
  });
});
