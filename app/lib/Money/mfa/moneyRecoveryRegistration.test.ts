import StorageWrapper from '../../../store/storage-wrapper';
import Logger from '../../../util/Logger';
import { syncRecoveryAfterEnroll } from '../../../core/MfaRecovery/syncRecoveryIdentifiers';
import { mobileMfaControllerAdapter } from '../../../util/identity/mfa/bindings';
import {
  MONEY_RECOVERY_REGISTRATION_STORAGE_KEY,
  moneyRecoveryRegistration,
} from './moneyRecoveryRegistration';

jest.mock('../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItemSync: jest.fn(() => null),
    setItem: jest.fn(async () => Promise.resolve()),
    removeItem: jest.fn(async () => Promise.resolve()),
  },
}));

jest.mock('../../../core/MfaRecovery/syncRecoveryIdentifiers', () => ({
  syncRecoveryAfterEnroll: jest.fn(),
}));

jest.mock('../../../util/identity/mfa/bindings', () => ({
  mobileMfaControllerAdapter: { getVerificationToken: jest.fn() },
}));

jest.mock('../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const mockSync = jest.mocked(syncRecoveryAfterEnroll);
const mockGetToken = jest.mocked(
  mobileMfaControllerAdapter.getVerificationToken,
);

const runVerifyMfa = () =>
  mockSync.mockImplementation(async (_method, { verifyMfa }) => {
    await verifyMfa();
  });

describe('moneyRecoveryRegistration', () => {
  beforeEach(async () => {
    await moneyRecoveryRegistration.clear();
    jest.clearAllMocks();
    mockSync.mockResolvedValue(undefined);
    mockGetToken.mockResolvedValue(null);
  });

  it('registers every enrolled method with wallet recovery and ends idle', async () => {
    const result = await moneyRecoveryRegistration.register(jest.fn());

    expect(result).toBe(true);
    expect(mockSync).toHaveBeenCalledWith('passkey', {
      verifyMfa: expect.any(Function),
    });
    expect(moneyRecoveryRegistration.getStatus()).toBe('idle');
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(
      MONEY_RECOVERY_REGISTRATION_STORAGE_KEY,
    );
  });

  it('saves and logs a failure', async () => {
    const error = new Error('cubist down');
    mockSync.mockRejectedValue(error);

    const result = await moneyRecoveryRegistration.register(jest.fn());

    expect(result).toBe(false);
    expect(moneyRecoveryRegistration.getStatus()).toBe('failed');
    expect(StorageWrapper.setItem).toHaveBeenCalledWith(
      MONEY_RECOVERY_REGISTRATION_STORAGE_KEY,
      'failed',
    );
    expect(Logger.error).toHaveBeenCalledWith(error, {
      tags: { feature: 'money_mfa', step: 'recovery_registration' },
    });
  });

  it('reuses a live verification instead of asking again', async () => {
    runVerifyMfa();
    mockGetToken.mockResolvedValue({ token: 'token' } as never);
    const verify = jest.fn();

    await moneyRecoveryRegistration.register(verify);

    expect(verify).not.toHaveBeenCalled();
  });

  it('asks to verify when there is no live verification', async () => {
    runVerifyMfa();
    const verify = jest.fn();

    await moneyRecoveryRegistration.register(verify);

    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('ignores a second registration while one is running', async () => {
    let finish: () => void = () => undefined;
    mockSync.mockImplementation(
      async () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    const first = moneyRecoveryRegistration.register(jest.fn());
    const second = await moneyRecoveryRegistration.register(jest.fn());
    finish();
    await first;

    expect(second).toBe(false);
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it('keeps the cleared status when a wallet reset happens mid-run', async () => {
    let fail: (error: Error) => void = () => undefined;
    mockSync.mockImplementation(
      async () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );

    const run = moneyRecoveryRegistration.register(jest.fn());
    await moneyRecoveryRegistration.clear();
    fail(new Error('late failure'));
    await run;

    expect(moneyRecoveryRegistration.getStatus()).toBe('idle');
  });

  it('notifies subscribers on each change', async () => {
    const listener = jest.fn();
    const unsubscribe = moneyRecoveryRegistration.subscribe(listener);

    await moneyRecoveryRegistration.register(jest.fn());
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(2);
  });
});
