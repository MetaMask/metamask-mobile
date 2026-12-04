import StorageWrapper from '../../../store/storage-wrapper';
import Logger from '../../../util/Logger';
import { syncRecoveryAfterEnroll } from '../../../core/MfaRecovery/syncRecoveryIdentifiers';
import { mobileMfaControllerAdapter } from '../../../util/identity/mfa/bindings';

export type MoneyRecoveryRegistrationStatus = 'idle' | 'registering' | 'failed';

export const MONEY_RECOVERY_REGISTRATION_STORAGE_KEY =
  '@MetaMask:moneyRecoveryRegistration';

// A run the app was killed in never finished, so it shows as failed.
const readPersisted = (): MoneyRecoveryRegistrationStatus => {
  const saved = StorageWrapper.getItemSync(
    MONEY_RECOVERY_REGISTRATION_STORAGE_KEY,
  );
  return saved === 'registering' || saved === 'failed' ? 'failed' : 'idle';
};

let status: MoneyRecoveryRegistrationStatus = readPersisted();
// Bumped by clear so a run already going can't write its result.
let generation = 0;
const listeners = new Set<() => void>();

const setStatus = (next: MoneyRecoveryRegistrationStatus) => {
  status = next;
  const write =
    next === 'idle'
      ? StorageWrapper.removeItem(MONEY_RECOVERY_REGISTRATION_STORAGE_KEY)
      : StorageWrapper.setItem(MONEY_RECOVERY_REGISTRATION_STORAGE_KEY, next);
  write.catch((error: Error) =>
    Logger.error(error, 'Money recovery registration status not saved'),
  );
  listeners.forEach((listener) => listener());
};

const register = async (verify: () => Promise<void>): Promise<boolean> => {
  if (status === 'registering') {
    return false;
  }
  const startedIn = generation;
  setStatus('registering');
  try {
    await syncRecoveryAfterEnroll('passkey', {
      verifyMfa: async () => {
        if (await mobileMfaControllerAdapter.getVerificationToken()) {
          return;
        }
        await verify();
      },
    });
  } catch (error) {
    Logger.error(
      error instanceof Error
        ? error
        : new Error('Money recovery registration failed'),
      { tags: { feature: 'money_mfa', step: 'recovery_registration' } },
    );
    if (startedIn === generation) {
      setStatus('failed');
    }
    return false;
  }
  if (startedIn === generation) {
    setStatus('idle');
  }
  return true;
};

export const moneyRecoveryRegistration = {
  getStatus: () => status,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  register,
  clear: async () => {
    generation += 1;
    status = 'idle';
    listeners.forEach((listener) => listener());
    await StorageWrapper.removeItem(MONEY_RECOVERY_REGISTRATION_STORAGE_KEY);
  },
};
