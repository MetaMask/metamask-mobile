const mockEngine: { controllerMessenger: unknown } = {
  controllerMessenger: { name: 'root-1' },
};

jest.mock('../Engine', () => ({
  __esModule: true,
  get default() {
    return mockEngine;
  },
}));

jest.mock('../Engine/messengers/mfa-recovery-controller-messenger', () => ({
  getMfaRecoveryServiceMessenger: jest.fn((root: unknown) => ({
    serviceMessengerFor: root,
  })),
}));

jest.mock('./services/mfa-recovery-service', () => ({
  MfaRecoveryService: jest.fn(),
}));

import { MfaRecoveryService } from './services/mfa-recovery-service';
import { getMfaRecoveryServiceMessenger } from '../Engine/messengers/mfa-recovery-controller-messenger';
import { getMfaRecoveryService } from './engineBindings';

describe('getMfaRecoveryService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds the service with the Engine messenger', () => {
    mockEngine.controllerMessenger = { name: 'root-build' };

    const service = getMfaRecoveryService();

    expect(service).toBeInstanceOf(MfaRecoveryService);
    expect(MfaRecoveryService).toHaveBeenCalledWith({
      messenger: { serviceMessengerFor: mockEngine.controllerMessenger },
    });
  });

  it('returns the same service while the Engine messenger is the same', () => {
    mockEngine.controllerMessenger = { name: 'root-reuse' };

    const first = getMfaRecoveryService();
    const second = getMfaRecoveryService();

    expect(second).toBe(first);
    expect(MfaRecoveryService).toHaveBeenCalledTimes(1);
    expect(getMfaRecoveryServiceMessenger).toHaveBeenCalledTimes(1);
  });

  it('builds a new service when the Engine messenger changes', () => {
    mockEngine.controllerMessenger = { name: 'root-a' };
    const first = getMfaRecoveryService();
    mockEngine.controllerMessenger = { name: 'root-b' };
    const second = getMfaRecoveryService();

    expect(second).not.toBe(first);
    expect(getMfaRecoveryServiceMessenger).toHaveBeenCalledTimes(2);
    expect(getMfaRecoveryServiceMessenger).toHaveBeenLastCalledWith(
      mockEngine.controllerMessenger,
    );
  });
});
