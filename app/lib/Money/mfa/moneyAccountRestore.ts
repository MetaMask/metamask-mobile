import Logger from '../../../util/Logger';
import {
  MpcMoneyAccountMismatchError,
  MpcMoneyAccountNoActiveKeyError,
  restoreMpcMoneyAccount,
} from './restoreMpcMoneyAccount';

export type MoneyAccountRestoreStatus =
  | 'idle'
  | 'verifying'
  | 'restoring'
  | 'restored'
  | 'failed';

const getRestoreFailureTag = (error: unknown) => {
  if (error instanceof MpcMoneyAccountMismatchError) {
    return 'address_mismatch';
  }
  if (error instanceof MpcMoneyAccountNoActiveKeyError) {
    return 'no_active_key';
  }
  return undefined;
};

let status: MoneyAccountRestoreStatus = 'idle';
let statusBeforeVerifying: MoneyAccountRestoreStatus = 'idle';
const listeners = new Set<() => void>();
const setStatus = (next: MoneyAccountRestoreStatus) => {
  status = next;
  listeners.forEach((listener) => listener());
};
const isBusy = () => status === 'verifying' || status === 'restoring';

/** Runs one sign-in at a time and remembers a failure until the next try or a wallet reset. */
export const moneyAccountRestore = {
  getStatus: (): MoneyAccountRestoreStatus => status,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Starts verification; false when a sign-in is already running. */
  begin: (): boolean => {
    if (isBusy()) {
      return false;
    }
    statusBeforeVerifying = status;
    setStatus('verifying');
    return true;
  },
  /** Ends a verification that didn't lead to a restore, e.g. cancelled. */
  end: () => {
    if (status === 'verifying') {
      setStatus(statusBeforeVerifying);
    }
  },
  restore: async (expectedAddress: string): Promise<'restored' | 'failed'> => {
    setStatus('restoring');
    try {
      await restoreMpcMoneyAccount(expectedAddress);
      setStatus('restored');
      return 'restored';
    } catch (error) {
      const failure = getRestoreFailureTag(error);
      if (failure) {
        Logger.error(error as Error, {
          tags: { feature: 'money-mfa', money_mfa_restore_failure: failure },
        });
      } else {
        Logger.error(error as Error, 'Money MPC account restore failed');
      }
      setStatus('failed');
      return 'failed';
    }
  },
  reset: () => setStatus('idle'),
};
