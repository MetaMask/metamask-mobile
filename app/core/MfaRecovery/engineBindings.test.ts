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
import {
  canProveSocialIdentifier,
  createMfaRecoveryService,
  createPasswordlessRecoveryService,
  getRecoveryIdentifierType,
} from './engineBindings';
describe('canProveSocialIdentifier', () => {
  it('allows Google on iOS and Android', () => {
    expect(canProveSocialIdentifier('ios', 'google')).toBe(true);
    expect(canProveSocialIdentifier('android', 'google')).toBe(true);
  });

  it('rejects Google on an unsupported platform', () => {
    expect(canProveSocialIdentifier('web', 'google')).toBe(false);
  });

  it('allows Apple on iOS only', () => {
    expect(canProveSocialIdentifier('ios', 'apple')).toBe(true);
    expect(canProveSocialIdentifier('android', 'apple')).toBe(false);
  });

  it('rejects Telegram and a missing provider', () => {
    expect(canProveSocialIdentifier('ios', 'telegram')).toBe(false);
    expect(canProveSocialIdentifier('ios', undefined)).toBe(false);
    expect(canProveSocialIdentifier('android', undefined)).toBe(false);
  });
});

describe('getRecoveryIdentifierType', () => {
  const originalApiEnv = process.env.MM_API_ENV;

  afterEach(() => {
    if (originalApiEnv === undefined) {
      delete process.env.MM_API_ENV;
    } else {
      process.env.MM_API_ENV = originalApiEnv;
    }
  });

  it('returns passkey on the dev API environment', () => {
    process.env.MM_API_ENV = 'dev';

    expect(getRecoveryIdentifierType()).toBe('passkey');
  });

  it('returns social on the uat API environment', () => {
    process.env.MM_API_ENV = 'uat';

    expect(getRecoveryIdentifierType()).toBe('social');
  });

  it('returns social when the API environment is unset', () => {
    delete process.env.MM_API_ENV;

    expect(getRecoveryIdentifierType()).toBe('social');
  });
});

describe('createMfaRecoveryService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds the service with the Engine messenger', () => {
    const service = createMfaRecoveryService();

    expect(service).toBeInstanceOf(MfaRecoveryService);
    expect(MfaRecoveryService).toHaveBeenCalledWith({
      messenger: { serviceMessengerFor: mockEngine.controllerMessenger },
    });
  });

  it('reuses the service messenger while the Engine messenger is the same', () => {
    mockEngine.controllerMessenger = { name: 'root-reuse' };

    createMfaRecoveryService();
    createMfaRecoveryService();

    const [first, second] = jest
      .mocked(MfaRecoveryService)
      .mock.calls.map(([callOptions]) => callOptions.messenger);
    expect(second).toBe(first);
    expect(getMfaRecoveryServiceMessenger).toHaveBeenCalledTimes(1);
  });

  it('builds a new service messenger when the Engine messenger changes', () => {
    mockEngine.controllerMessenger = { name: 'root-a' };
    createMfaRecoveryService();
    mockEngine.controllerMessenger = { name: 'root-b' };
    createMfaRecoveryService();

    expect(getMfaRecoveryServiceMessenger).toHaveBeenCalledTimes(2);
    expect(getMfaRecoveryServiceMessenger).toHaveBeenLastCalledWith(
      mockEngine.controllerMessenger,
    );
  });
});

describe('createPasswordlessRecoveryService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds the service with the Engine messenger', () => {
    const service = createPasswordlessRecoveryService();

    expect(service).toBeInstanceOf(MfaRecoveryService);
    expect(MfaRecoveryService).toHaveBeenCalledWith({
      messenger: { serviceMessengerFor: mockEngine.controllerMessenger },
    });
  });
});
