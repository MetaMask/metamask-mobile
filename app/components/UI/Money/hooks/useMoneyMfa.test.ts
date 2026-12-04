import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type { EnrolledCredential } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../../locales/i18n';
import {
  ToastContext,
  ToastVariants,
} from '../../../../component-library/components/Toast';
import { IconName } from '../../../../component-library/components/Icons/Icon';
import { useMfa } from '../../../../util/identity/mfa';
import { selectMoneyEnableMfaFlag } from '../selectors/featureFlags';
import { selectIsMoneyAccountVisible } from '../selectors/visibility';
import { selectMfaUiKitEnabled } from '../../../../selectors/featureFlagController/mfaUiKit';
import { isMpcMoneyKeyringBuildEnabled } from '../../../../constants/featureFlags';
import { mobileMfaControllerAdapter } from '../../../../util/identity/mfa/bindings';
import { useMoneyMfa } from './useMoneyMfa';
import { moneyMfaStore } from '../../../../lib/Money/mfa/moneyMfaStore';
import {
  moneyAccountMigration,
  type MoneyAccountMigrationStatus,
} from '../../../../lib/Money/mfa/moneyAccountMigration';
import { restoreMpcMoneyAccount } from '../../../../lib/Money/mfa/restoreMpcMoneyAccount';
import {
  moneyRecoveryRegistration,
  type MoneyRecoveryRegistrationStatus,
} from '../../../../lib/Money/mfa/moneyRecoveryRegistration';
import { moneyAccountRestore } from '../../../../lib/Money/mfa/moneyAccountRestore';
import { selectMfaMoneyAccountLifecycle } from '../../../../selectors/moneyAccountLifecycleController';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import Logger from '../../../../util/Logger';
import { verifyMoneyMfa } from '../../../../lib/Money/mfa/verifyMoneyMfa';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => Promise.resolve(null)),
    getItemSync: jest.fn(() => null),
    setItem: jest.fn(async () => Promise.resolve()),
  },
}));

jest.mock('../../../../util/identity/mfa', () => ({
  useMfa: jest.fn(),
}));

jest.mock('../../../../lib/Money/mfa/verifyMoneyMfa', () => ({
  verifyMoneyMfa: jest.fn(),
}));
jest.mock('../../../../constants/featureFlags', () => ({
  ...jest.requireActual('../../../../constants/featureFlags'),
  isMpcMoneyKeyringBuildEnabled: jest.fn(),
}));

jest.mock('../../../../util/identity/mfa/bindings', () => ({
  mobileMfaControllerAdapter: {
    refreshEnrolledCredentials: jest.fn(),
  },
}));

jest.mock('../../../../lib/Money/mfa/restoreMpcMoneyAccount', () => ({
  restoreMpcMoneyAccount: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../lib/Money/mfa/moneyAccountMigration', () => {
  let status = 'not_started';
  const listeners = new Set<() => void>();
  const setStatus = (next: string) => {
    status = next;
    listeners.forEach((listener) => listener());
  };
  return {
    moneyAccountMigration: {
      getStatus: () => status,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      start: jest.fn(),
      reset: () => setStatus('not_started'),
      setStatusForTest: setStatus,
    },
  };
});

jest.mock('../../../../lib/Money/mfa/moneyRecoveryRegistration', () => {
  let status = 'idle';
  const listeners = new Set<() => void>();
  const setStatus = (next: string) => {
    status = next;
    listeners.forEach((listener) => listener());
  };
  return {
    moneyRecoveryRegistration: {
      getStatus: () => status,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      register: jest.fn(),
      reset: () => setStatus('idle'),
      setStatusForTest: setStatus,
    },
  };
});

const mockUseSelector = jest.mocked(useSelector);
const mockRegister = jest.mocked(moneyRecoveryRegistration.register);
const setRecovery = (status: MoneyRecoveryRegistrationStatus) =>
  act(() => {
    (
      moneyRecoveryRegistration as unknown as {
        setStatusForTest: (next: MoneyRecoveryRegistrationStatus) => void;
      }
    ).setStatusForTest(status);
  });
const mockUseMfa = jest.mocked(useMfa);
const mockIsMpcKeyringEnabled = jest.mocked(isMpcMoneyKeyringBuildEnabled);
const mockStart = jest.mocked(moneyAccountMigration.start);
const setMigration = (status: MoneyAccountMigrationStatus) =>
  act(() => {
    (
      moneyAccountMigration as unknown as {
        setStatusForTest: (next: MoneyAccountMigrationStatus) => void;
      }
    ).setStatusForTest(status);
  });

const deferMigration = () => {
  let finish: (ok: boolean) => void = () => undefined;
  mockStart.mockImplementation(
    async () =>
      new Promise<void>((resolve, reject) => {
        setMigration('migrating');
        finish = (ok) => {
          setMigration(ok ? 'done' : 'failed');
          if (ok) resolve();
          else reject(new Error('migration failed'));
        };
      }),
  );
  return (ok: boolean) => finish(ok);
};
const mockRefreshEnrolledCredentials = jest.mocked(
  mobileMfaControllerAdapter.refreshEnrolledCredentials,
);

const mockRestore = jest.mocked(restoreMpcMoneyAccount);
const mockLoggerError = jest.mocked(Logger.error);

const MPC_ADDRESS = '0xAbC0000000000000000000000000000000000002';
const EOA_ADDRESS = '0x0000000000000000000000000000000000000001';
const mfaLifecycle = {
  type: 'mfa',
  identity: {
    currentAddress: MPC_ADDRESS.toLowerCase(),
    previousAddresses: [EOA_ADDRESS],
    status: 'DONE',
    migration: null,
  },
};

const mockEnroll = jest.fn();
const mockVerifyOrEnroll = jest.fn();
const mockShowToast = jest.fn();

const activePasskey: EnrolledCredential = {
  id: 'passkey',
  type: 'passkey',
  status: 'active',
};

const activeTotp: EnrolledCredential = {
  id: 'totp',
  type: 'totp',
  status: 'active',
};

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(
    ToastContext.Provider,
    {
      value: {
        toastRef: {
          current: { showToast: mockShowToast, closeToast: jest.fn() },
        },
      },
    },
    children,
  );

const arrange = ({
  isFlagEnabled = true,
  isKitEnabled = true,
  isMpcKeyringEnabled = true,
  isMoneyAccountVisible = true,
  credentials = [],
  lifecycle,
  primaryAddress,
}: {
  isFlagEnabled?: boolean;
  isKitEnabled?: boolean;
  isMpcKeyringEnabled?: boolean;
  isMoneyAccountVisible?: boolean;
  credentials?: EnrolledCredential[];
  lifecycle?: typeof mfaLifecycle;
  primaryAddress?: string;
} = {}) => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectMoneyEnableMfaFlag) return isFlagEnabled;
    if (selector === selectMfaUiKitEnabled) return isKitEnabled;
    if (selector === selectIsMoneyAccountVisible) return isMoneyAccountVisible;
    if (selector === selectMfaMoneyAccountLifecycle) return lifecycle;
    if (selector === selectPrimaryMoneyAccount)
      return primaryAddress ? { address: primaryAddress } : undefined;
    return undefined;
  });
  mockIsMpcKeyringEnabled.mockReturnValue(isMpcKeyringEnabled);
  mockUseMfa.mockReturnValue({
    credentials,
    enroll: mockEnroll,
    verifyOrEnroll: mockVerifyOrEnroll,
  } as unknown as ReturnType<typeof useMfa>);
  return renderHook(() => useMoneyMfa(), { wrapper });
};

const expectConfirmationPending = () =>
  expect(moneyMfaStore.getState().hasUnseenEnabledConfirmation).toBe(true);

const expectToast = (labelKey: string) =>
  expect(mockShowToast).toHaveBeenCalledWith(
    expect.objectContaining({
      labelOptions: [{ label: strings(labelKey) }],
    }),
  );

describe('useMoneyMfa', () => {
  beforeEach(() => {
    moneyAccountRestore.reset();
    jest.clearAllMocks();
    moneyMfaStore.reset();
    moneyAccountMigration.reset();
    (moneyRecoveryRegistration as unknown as { reset: () => void }).reset();
    mockRegister.mockResolvedValue(true);
    mockEnroll.mockResolvedValue({});
    mockVerifyOrEnroll.mockResolvedValue({});
    jest.mocked(verifyMoneyMfa).mockImplementation((options) =>
      mockVerifyOrEnroll({
        ...options,
        verifyOnly: true,
        verifyWith: options.methods,
      }),
    );
    mockStart.mockImplementation(async () => {
      setMigration('migrating');
      setMigration('done');
    });
    mockRefreshEnrolledCredentials.mockResolvedValue([]);
    mockRestore.mockResolvedValue(undefined);
  });

  describe('status', () => {
    it('returns unavailable when the Money MFA flag is off', () => {
      const { result } = arrange({ isFlagEnabled: false });

      expect(result.current.status).toBe('unavailable');
    });

    it('returns unavailable when the Money account is not visible', () => {
      const { result } = arrange({ isMoneyAccountVisible: false });

      expect(result.current.status).toBe('unavailable');
    });

    it('returns unavailable when the MFA kit is disabled', () => {
      const { result } = arrange({ isKitEnabled: false });

      expect(result.current.status).toBe('unavailable');
    });

    it('returns unavailable when the build has no MPC Money keyring', () => {
      const { result } = arrange({ isMpcKeyringEnabled: false });

      expect(result.current.status).toBe('unavailable');
    });

    it('returns not_set_up when 2FA was never turned on, even with both methods', () => {
      const { result } = arrange({ credentials: [activePasskey, activeTotp] });

      expect(result.current.status).toBe('not_set_up');
    });

    it('returns enabled when 2FA is on', () => {
      setMigration('done');
      moneyMfaStore.setState({ isMoneyAccountMfaEnabled: true });

      const { result } = arrange();

      expect(result.current.status).toBe('enabled');
    });

    it('returns off when the migration is done and 2FA is off', () => {
      setMigration('done');

      const { result } = arrange();

      expect(result.current.status).toBe('off');
    });

    it('returns failed when the migration failed', () => {
      setMigration('failed');

      const { result } = arrange();

      expect(result.current.status).toBe('failed');
    });

    it('returns setting_up while wallet recovery is registering, without starting a migration', () => {
      setRecovery('registering');

      const { result } = arrange();

      expect(result.current.status).toBe('setting_up');
      expect(mockStart).not.toHaveBeenCalled();
    });

    it('returns failed when wallet recovery registration failed, even with 2FA on', () => {
      setMigration('done');
      moneyMfaStore.setState({ isMoneyAccountMfaEnabled: true });
      setRecovery('failed');

      const { result } = arrange();

      expect(result.current.status).toBe('failed');
    });

    it('returns setting_up and resumes a migration that was interrupted', async () => {
      const finish = deferMigration();
      setMigration('migrating');

      const { result } = arrange();

      expect(result.current.status).toBe('setting_up');
      expect(mockStart).toHaveBeenCalledWith('resume');
      await act(async () => {
        finish(true);
      });
      expect(result.current.status).toBe('enabled');
      expectConfirmationPending();
    });

    it('returns sign_in_required when the mfa account is not restored on this device', () => {
      const { result } = arrange({
        lifecycle: mfaLifecycle,
        primaryAddress: EOA_ADDRESS,
      });

      expect(result.current.status).toBe('sign_in_required');
    });

    it('returns enabled when the primary Money account is the restored mfa account', () => {
      moneyMfaStore.setState({ isMoneyAccountMfaEnabled: true });
      const { result } = arrange({
        lifecycle: mfaLifecycle,
        primaryAddress: MPC_ADDRESS,
      });

      expect(result.current.status).toBe('enabled');
    });

    it('does not resume while the flag is off', () => {
      setMigration('migrating');

      const { result } = arrange({ isFlagEnabled: false });

      expect(result.current.status).toBe('unavailable');
      expect(mockStart).not.toHaveBeenCalled();
    });
  });

  describe('turnOn', () => {
    it('asks the kit to verify or set up passkey and authenticator app with a fresh check', async () => {
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
        methods: ['passkey', 'totp'],
        verifyWith: ['passkey', 'totp'],
        maxSessionAgeMs: 0,
        reason: expect.objectContaining({ operation: 'money.mfa.setup' }),
      });
    });

    it('passes the requested presentation to the kit', async () => {
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn('card');
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: expect.objectContaining({
            operation: 'money.mfa.setup',
            presentation: 'card',
          }),
        }),
      );
    });

    it('migrates, turns 2FA on and leaves the confirmation for Money home on first setup', async () => {
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockStart).toHaveBeenCalledWith('turn_on');
      expect(result.current.status).toBe('enabled');
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(true);
      expectConfirmationPending();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('turns 2FA back on without migrating when the restored account is already the 2FA account', async () => {
      setMigration('failed');
      const { result } = arrange({
        lifecycle: mfaLifecycle,
        primaryAddress: MPC_ADDRESS,
      });

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockStart).not.toHaveBeenCalled();
      expect(result.current.status).toBe('enabled');
      expectToast('money.mfa.toast_on');
    });

    it('shows the failed banner when a run failed on an account that is already the 2FA account', () => {
      setMigration('failed');
      const { result } = arrange({
        lifecycle: mfaLifecycle,
        primaryAddress: MPC_ADDRESS,
      });

      expect(result.current.status).toBe('failed');
    });

    it('shows the setting-up banner again for a new migration', async () => {
      moneyMfaStore.setState({ isMigrationBannerDismissed: true });
      const finish = deferMigration();
      const { result } = arrange();

      let turnOn: Promise<void> = Promise.resolve();
      await act(async () => {
        turnOn = result.current.turnOn();
      });

      expect(result.current.status).toBe('setting_up');
      expect(result.current.isSettingUpBannerDismissed).toBe(false);
      await act(async () => {
        finish(true);
        await turnOn;
      });
    });

    it('starts a new migration when the wallet was reset during the previous one', async () => {
      deferMigration();
      const { result } = arrange();
      await act(async () => {
        void result.current.turnOn();
      });
      expect(mockStart).toHaveBeenCalledTimes(1);

      act(() => {
        moneyAccountMigration.reset();
      });
      const finish = deferMigration();
      let second: Promise<void> = Promise.resolve();
      await act(async () => {
        second = result.current.turnOn();
      });

      expect(mockStart).toHaveBeenCalledTimes(2);
      await act(async () => {
        finish(true);
        await second;
      });
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(true);
    });

    it('leaves 2FA off when the migration fails', async () => {
      const finish = deferMigration();
      const { result } = arrange();

      let turnOn: Promise<void> = Promise.resolve();
      await act(async () => {
        turnOn = result.current.turnOn();
      });
      await act(async () => {
        finish(false);
        await turnOn;
      });

      expect(result.current.status).toBe('failed');
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(false);
      expect(moneyMfaStore.getState().hasUnseenEnabledConfirmation).toBe(false);
    });

    it('turns 2FA back on with a toast and no migration when it was done before', async () => {
      setMigration('done');
      const { result } = arrange({ credentials: [activePasskey, activeTotp] });

      await act(async () => {
        await result.current.turnOn();
      });

      expect(result.current.status).toBe('enabled');
      expect(mockStart).not.toHaveBeenCalled();
      expect(moneyMfaStore.getState().hasUnseenEnabledConfirmation).toBe(false);
      expectToast('money.mfa.toast_on');
    });

    it('leaves state unchanged when the kit is cancelled', async () => {
      mockVerifyOrEnroll.mockRejectedValue(new Error('flow_cancelled'));
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockStart).not.toHaveBeenCalled();
      expect(result.current.status).toBe('not_set_up');
    });

    it('does nothing while the migration is running', async () => {
      const finish = deferMigration();
      setMigration('migrating');
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      await act(async () => {
        finish(true);
      });
    });
  });

  describe('turnOn wallet recovery', () => {
    it('registers wallet recovery after verification and before the migration', async () => {
      const order: string[] = [];
      mockRegister.mockImplementation(async () => {
        order.push('register');
        return true;
      });
      mockStart.mockImplementation(async () => {
        order.push('migrate');
      });
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(order).toEqual(['register', 'migrate']);
    });

    it('still migrates when wallet recovery registration fails', async () => {
      mockRegister.mockImplementation(async () => {
        setRecovery('failed');
        return false;
      });
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockStart).toHaveBeenCalledWith('turn_on');
      expect(result.current.status).toBe('failed');
    });

    it('skips registration when verification is cancelled', async () => {
      mockVerifyOrEnroll.mockRejectedValueOnce(new Error('cancelled'));
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOn();
      });

      expect(mockRegister).not.toHaveBeenCalled();
    });

    it('verifies with a Money method when registration needs a new check', async () => {
      mockRegister.mockImplementation(async (verify) => {
        await verify();
        return true;
      });
      const { result } = arrange({ credentials: [activePasskey] });

      await act(async () => {
        await result.current.turnOn();
      });

      expect(verifyMoneyMfa).toHaveBeenCalledWith(
        expect.objectContaining({ methods: ['passkey', 'totp'] }),
        [activePasskey],
      );
    });
  });

  describe('addPasskey', () => {
    it('adds a passkey without turning on 2-step verification', async () => {
      const { result } = arrange();

      await act(async () => {
        await result.current.addPasskey();
      });

      expect(mockEnroll).toHaveBeenCalledWith({
        method: 'passkey',
        reason: expect.objectContaining({ operation: 'money.mfa.addPasskey' }),
      });
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(false);
    });

    it('skips adding a passkey when one is active', async () => {
      const { result } = arrange({ credentials: [activePasskey] });

      await act(async () => {
        await result.current.addPasskey();
      });

      expect(mockEnroll).not.toHaveBeenCalled();
    });

    it('resolves when adding the passkey is cancelled', async () => {
      mockEnroll.mockRejectedValue(new Error('flow_cancelled'));
      const { result } = arrange();

      await act(async () => {
        await result.current.addPasskey();
      });

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
    });
  });

  describe('showEnabledConfirmation', () => {
    it('drops a pending confirmation when 2FA is turned off', async () => {
      moneyMfaStore.setState({
        isMoneyAccountMfaEnabled: true,
        hasUnseenEnabledConfirmation: true,
      });
      setMigration('done');
      const { result } = arrange();

      await act(async () => {
        await result.current.turnOff();
      });
      mockShowToast.mockClear();
      let shown = true;
      act(() => {
        shown = result.current.showEnabledConfirmation();
      });

      expect(shown).toBe(false);
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('shows the success toast once after setup', async () => {
      moneyMfaStore.setState({ hasUnseenEnabledConfirmation: true });
      const { result } = arrange();

      let shown: boolean[] = [];
      act(() => {
        shown = [
          result.current.showEnabledConfirmation(),
          result.current.showEnabledConfirmation(),
        ];
      });

      expect(shown).toEqual([true, false]);
      expectToast('money.mfa.toast_on');
      expect(mockShowToast).toHaveBeenCalledTimes(1);
      expect(moneyMfaStore.getState().hasUnseenEnabledConfirmation).toBe(false);
    });

    it('shows nothing when there is no new setup', () => {
      const { result } = arrange();

      let shown = true;
      act(() => {
        shown = result.current.showEnabledConfirmation();
      });

      expect(shown).toBe(false);
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  describe('retry', () => {
    it('runs the migration again without the kit', async () => {
      setMigration('failed');
      const { result } = arrange();

      await act(async () => {
        await result.current.retry();
      });

      expect(mockStart).toHaveBeenCalledWith('retry');
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(result.current.status).toBe('enabled');
      expectConfirmationPending();
    });

    it('registers wallet recovery again without migrating when only registration failed', async () => {
      setMigration('done');
      setRecovery('failed');
      const { result } = arrange();

      await act(async () => {
        await result.current.retry();
      });

      expect(mockRegister).toHaveBeenCalledTimes(1);
      expect(mockStart).not.toHaveBeenCalled();
    });

    it('skips registration when only the migration failed', async () => {
      setMigration('failed');
      const { result } = arrange();

      await act(async () => {
        await result.current.retry();
      });

      expect(mockRegister).not.toHaveBeenCalled();
      expect(mockStart).toHaveBeenCalledWith('retry');
    });

    it('shows the setting-up banner again after it was dismissed', async () => {
      setMigration('failed');
      moneyMfaStore.setState({ isMigrationBannerDismissed: true });
      const { result } = arrange();

      await act(async () => {
        await result.current.retry();
      });

      expect(moneyMfaStore.getState().isMigrationBannerDismissed).toBe(false);
    });
  });

  describe('turnOff', () => {
    beforeEach(() => {
      setMigration('done');
      moneyMfaStore.setState({ isMoneyAccountMfaEnabled: true });
    });

    it('verifies with a Money method, turns 2FA off and shows a toast', async () => {
      const { result } = arrange({ credentials: [activePasskey, activeTotp] });

      await act(async () => {
        await result.current.turnOff();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
        methods: ['passkey', 'totp'],
        verifyWith: ['passkey', 'totp'],
        maxSessionAgeMs: 0,
        verifyOnly: true,
        reason: expect.objectContaining({ operation: 'money.mfa.turnOff' }),
      });
      expect(result.current.status).toBe('off');
      expectToast('money.mfa.toast_off');
    });

    it('still asks for verification without setting anything up when no credentials are loaded', async () => {
      const { result } = arrange({ credentials: [] });

      await act(async () => {
        await result.current.turnOff();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith(
        expect.objectContaining({
          methods: ['passkey', 'totp'],
          verifyWith: ['passkey', 'totp'],
          maxSessionAgeMs: 0,
          verifyOnly: true,
        }),
      );
    });

    it('asks for a passkey or authenticator app even when email is the only active method', async () => {
      const activeEmail: EnrolledCredential = {
        id: 'email',
        type: 'email_otp',
        status: 'active',
        verified: true,
      };
      const { result } = arrange({ credentials: [activeEmail] });

      await act(async () => {
        await result.current.turnOff();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith(
        expect.objectContaining({
          methods: ['passkey', 'totp'],
          verifyWith: ['passkey', 'totp'],
          verifyOnly: true,
        }),
      );
    });

    it('keeps 2FA on when verification is cancelled', async () => {
      mockVerifyOrEnroll.mockRejectedValue(new Error('flow_cancelled'));
      const { result } = arrange({ credentials: [activePasskey] });

      await act(async () => {
        await result.current.turnOff();
      });

      expect(result.current.status).toBe('enabled');
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  describe('signIn', () => {
    const arrangeSignIn = () =>
      arrange({ lifecycle: mfaLifecycle, primaryAddress: EOA_ADDRESS });

    it('verifies with any enrolled money method and a fresh check, without asking to set up a missing one', async () => {
      const { result } = arrangeSignIn();

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
        methods: ['passkey', 'totp'],
        verifyWith: ['passkey', 'totp'],
        maxSessionAgeMs: 0,
        verifyOnly: true,
        reason: {
          operation: 'money.mpcRestore',
          verifyDescription: strings('money.mfa.sign_in_verify_description'),
        },
      });
    });

    it('restores the mfa account, turns 2FA on and shows a toast', async () => {
      const { result } = arrangeSignIn();

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockRestore).toHaveBeenCalledWith(MPC_ADDRESS.toLowerCase());
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(true);
      expectToast('money.mfa.sign_in_toast');
    });

    it('skips the restore when verification is cancelled', async () => {
      mockVerifyOrEnroll.mockRejectedValue(new Error('flow_cancelled'));
      const { result } = arrangeSignIn();

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockRestore).not.toHaveBeenCalled();
      expect(result.current.status).toBe('sign_in_required');
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('logs the failure and returns sign_in_failed without a toast', async () => {
      const error = new Error('restore failed');
      mockRestore.mockRejectedValue(error);
      const { result } = arrangeSignIn();

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockLoggerError).toHaveBeenCalledWith(
        error,
        'Money MPC account restore failed',
      );
      expect(moneyMfaStore.getState().isMoneyAccountMfaEnabled).toBe(false);
      expect(mockShowToast).not.toHaveBeenCalled();
      expect(result.current.status).toBe('sign_in_failed');
    });

    it('returns sign_in_required again after a retry starts', async () => {
      mockRestore.mockRejectedValueOnce(new Error('restore failed'));
      const { result } = arrangeSignIn();
      await act(async () => {
        await result.current.signIn();
      });
      let finish: () => void = () => undefined;
      mockRestore.mockImplementation(
        async () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );

      let retry: Promise<void> = Promise.resolve();
      await act(async () => {
        retry = result.current.signIn();
      });

      expect(result.current.status).toBe('signing_in');
      await act(async () => {
        finish();
        await retry;
      });
    });

    it('returns signing_in and restores once while a restore is running', async () => {
      let finish: () => void = () => undefined;
      mockRestore.mockImplementation(
        async () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      const { result } = arrangeSignIn();

      let first: Promise<void> = Promise.resolve();
      let second: Promise<void> = Promise.resolve();
      await act(async () => {
        first = result.current.signIn();
        second = result.current.signIn();
      });

      expect(result.current.status).toBe('signing_in');
      expect(mockRestore).toHaveBeenCalledTimes(1);
      await act(async () => {
        finish();
        await Promise.all([first, second]);
      });
      expectToast('money.mfa.sign_in_toast');
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('keeps sign_in_required while verification is open', async () => {
      let finishVerify: () => void = () => undefined;
      mockVerifyOrEnroll.mockImplementation(
        () =>
          new Promise((resolve) => {
            finishVerify = () => resolve({ token: { accessToken: 't' } });
          }) as ReturnType<typeof mockVerifyOrEnroll>,
      );
      const { result } = arrangeSignIn();

      let signIn: Promise<void> = Promise.resolve();
      await act(async () => {
        signIn = result.current.signIn();
      });
      const statusDuringVerify = result.current.status;
      await act(async () => {
        finishVerify();
        await signIn;
      });

      expect(statusDuringVerify).toBe('sign_in_required');
      expect(mockRestore).toHaveBeenCalledTimes(1);
    });

    it('ignores a second sign-in while verification is open', async () => {
      let finishVerify: () => void = () => undefined;
      mockVerifyOrEnroll.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishVerify = () => resolve({ token: { accessToken: 't' } });
          }) as ReturnType<typeof mockVerifyOrEnroll>,
      );
      const { result } = arrangeSignIn();

      let first: Promise<void> = Promise.resolve();
      await act(async () => {
        first = result.current.signIn();
      });
      await act(async () => {
        await result.current.signIn();
      });
      await act(async () => {
        finishVerify();
        await first;
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
      expect(mockRestore).toHaveBeenCalledTimes(1);
    });

    it('lets the user sign in again after cancelling verification', async () => {
      mockVerifyOrEnroll.mockRejectedValueOnce(new Error('flow_cancelled'));
      const { result } = arrangeSignIn();
      await act(async () => {
        await result.current.signIn();
      });

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(2);
      expect(mockRestore).toHaveBeenCalledTimes(1);
      expectToast('money.mfa.sign_in_toast');
    });

    it('does nothing without an mfa account', async () => {
      const { result } = arrange();

      await act(async () => {
        await result.current.signIn();
      });

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(mockRestore).not.toHaveBeenCalled();
    });
  });

  describe('dismissSettingUpBanner', () => {
    it('remembers that the setting-up banner was closed', () => {
      const { result } = arrange();

      act(() => {
        result.current.dismissSettingUpBanner();
      });

      expect(result.current.isSettingUpBannerDismissed).toBe(true);
    });
  });

  describe('refreshCredentials', () => {
    it('refreshes the enrolled credentials when MFA is available', () => {
      const { result } = arrange();

      result.current.refreshCredentials();

      expect(mockRefreshEnrolledCredentials).toHaveBeenCalledTimes(1);
    });

    it('skips the refresh when MFA is unavailable', () => {
      const { result } = arrange({ isFlagEnabled: false });

      result.current.refreshCredentials();

      expect(mockRefreshEnrolledCredentials).not.toHaveBeenCalled();
    });
  });
});
