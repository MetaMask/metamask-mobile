import { Platform } from 'react-native';
import { selectEnrolledCredentials } from '../../selectors/identity';
import Logger from '../../util/Logger';
import { mobileMfaControllerAdapter } from '../../util/identity/mfa/bindings';
import type { MfaReason } from '../../util/identity/mfa/engine/types';
import { verifyOrEnroll } from '../../util/identity/mfa/useMfa';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';
import {
  MODAL_SETTLE_MS,
  getRecoverySyncProgress,
  removePasskeyFromRecoveryWithProgress,
  syncRecoveryInBackground,
} from './recoverySync';
import {
  removePasskeyFromRecovery,
  syncRecoveryAfterEnroll,
} from './syncRecoveryIdentifiers';

jest.mock('./syncRecoveryIdentifiers', () => ({
  syncRecoveryAfterEnroll: jest.fn(),
  removePasskeyFromRecovery: jest.fn(),
}));

const mockGetStatus = jest.fn();
jest.mock('./engineBindings', () => ({
  getMfaRecoveryService: (): { getStatus: typeof mockGetStatus } => ({
    getStatus: mockGetStatus,
  }),
}));

jest.mock('./isMfaRecoveryEnabled', () => ({
  isMfaRecoveryEnabled: jest.fn(),
}));

jest.mock('../../util/identity/mfa/bindings', () => ({
  mobileMfaControllerAdapter: { getVerificationToken: jest.fn() },
}));

jest.mock('../../util/identity/mfa/useMfa', () => ({
  verifyOrEnroll: jest.fn(),
}));

let mockActiveFlow: object | undefined;
const mockFlowListeners = new Set<() => void>();
jest.mock('../../util/identity/mfa/engine/activeFlow', () => ({
  getActiveMfaFlow: (): object | undefined => mockActiveFlow,
  subscribeToActiveMfaFlow: (listener: () => void): (() => void) => {
    mockFlowListeners.add(listener);
    return () => mockFlowListeners.delete(listener);
  },
}));

jest.mock('../redux', () => ({
  __esModule: true,
  default: { store: { getState: (): object => ({}) } },
}));

jest.mock('../../selectors/identity', () => ({
  selectEnrolledCredentials: jest.fn(),
}));

type SyncOptions = Parameters<typeof syncRecoveryAfterEnroll>[1];

const mockSync = jest.mocked(syncRecoveryAfterEnroll);
const mockRemove = jest.mocked(removePasskeyFromRecovery);
const mockGetVerificationToken = jest.mocked(
  mobileMfaControllerAdapter.getVerificationToken,
);
const mockVerifyOrEnroll = jest.mocked(verifyOrEnroll);
const mockIsEnabled = jest.mocked(isMfaRecoveryEnabled);
const mockSelectCredentials = jest.mocked(selectEnrolledCredentials);

const REASON: MfaReason = { operation: 'settings.addPasskey' };
const ACTIVE_SESSION = {
  accessToken: 'token',
  expiresIn: 900,
  obtainedAt: 1_000,
  claims: { sub: 'profile', amr: ['passkey'], exp: 1_900 },
};

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
}

const pending: Deferred[] = [];

const deferred = (): Deferred => {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const entry = { promise, resolve, reject };
  pending.push(entry);
  return entry;
};

/** Mimics a sync or removal with recovery work: verifies, then waits on `work`. */
const verifyThen =
  (work: Promise<void>) =>
  async (_arg: unknown, options: SyncOptions): Promise<void> => {
    await options.verifyMfa();
    await work;
  };

const advance = async (ms = 0): Promise<void> => {
  await jest.advanceTimersByTimeAsync(ms);
};

const phase = (): string => getRecoverySyncProgress().phase;

describe('recoverySync', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Platform.OS = 'ios';
    mockActiveFlow = undefined;
    mockFlowListeners.clear();
    mockIsEnabled.mockReturnValue(true);
    mockGetVerificationToken.mockResolvedValue(ACTIVE_SESSION);
    mockGetStatus.mockReturnValue('Enabled');
  });

  afterEach(async () => {
    // Settle what a test left running, so the next one starts idle.
    pending.splice(0).forEach(({ resolve }) => resolve());
    await advance(MODAL_SETTLE_MS * 4);
    Platform.OS = originalOS;
    jest.useRealTimers();
  });

  describe('syncRecoveryInBackground', () => {
    it('shows progress once modals settle and goes idle when the sync ends', async () => {
      const sync = deferred();
      mockSync.mockImplementation(verifyThen(sync.promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance();
      expect(phase()).toBe('idle');
      await advance(MODAL_SETTLE_MS);
      expect(phase()).toBe('running');

      sync.resolve();
      await advance();
      expect(phase()).toBe('idle');
    });

    it('does not show progress when the sync has no recovery work', async () => {
      mockSync.mockResolvedValue(undefined);

      syncRecoveryInBackground('passkey', REASON);
      await advance(MODAL_SETTLE_MS);

      expect(mockSync).toHaveBeenCalledWith('passkey', {
        verifyMfa: expect.any(Function),
      });
      expect(phase()).toBe('idle');
    });

    it('never shows progress when the sync ends before modals settle on iOS', async () => {
      const sync = deferred();
      mockSync.mockImplementation(verifyThen(sync.promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance();
      sync.resolve();
      await advance(MODAL_SETTLE_MS);

      expect(phase()).toBe('idle');
    });

    it.each([
      ['setup', 'NotEnabled'],
      ['update', 'Enabled'],
    ])('uses the %s copy when recovery is %s', async (copy, status) => {
      mockGetStatus.mockReturnValue(status);
      mockSync.mockImplementation(verifyThen(deferred().promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance(MODAL_SETTLE_MS);

      expect(getRecoverySyncProgress()).toStrictEqual({
        phase: 'running',
        copy,
      });
    });

    it('logs a failed sync without throwing and goes idle', async () => {
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      const syncError = new Error('sync failed');
      mockSync.mockRejectedValue(syncError);

      syncRecoveryInBackground('passkey', REASON);
      await advance();

      expect(errorSpy).toHaveBeenCalledWith(syncError, {
        tags: { feature: 'mfa', operation: REASON.operation },
      });
      expect(phase()).toBe('idle');
      errorSpy.mockRestore();
    });

    it('hides progress while the user verifies and shows it again after', async () => {
      mockGetVerificationToken.mockResolvedValue(null);
      const verify = deferred();
      mockVerifyOrEnroll.mockImplementation(async () => {
        await verify.promise;
        return { credentials: [] };
      });
      mockSync.mockImplementation(verifyThen(deferred().promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance(MODAL_SETTLE_MS);
      expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
        methods: ['passkey'],
        verifyWith: ['passkey'],
        reason: REASON,
      });
      expect(phase()).toBe('hidden');

      verify.resolve();
      await advance();
      expect(phase()).toBe('hidden');
      await advance(MODAL_SETTLE_MS);
      expect(phase()).toBe('running');
    });

    it('verifies under a recovery operation when Auth reason is not a kit operation', async () => {
      mockGetVerificationToken.mockResolvedValue(null);
      mockVerifyOrEnroll.mockResolvedValue({ credentials: [] });
      mockSync.mockImplementation(verifyThen(Promise.resolve()));

      syncRecoveryInBackground('passkey', { operation: 'not a kit operation' });
      await advance(MODAL_SETTLE_MS * 2);

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: { operation: 'settings.passwordlessRecoverySync' },
        }),
      );
    });

    it('skips verification when a session is active', async () => {
      mockSync.mockImplementation(verifyThen(deferred().promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance(MODAL_SETTLE_MS);

      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(phase()).toBe('running');
    });

    it('shows progress and verifies without waiting for modals on Android', async () => {
      Platform.OS = 'android';
      mockGetVerificationToken.mockResolvedValue(null);
      mockVerifyOrEnroll.mockResolvedValue({ credentials: [] });
      mockSync.mockImplementation(verifyThen(deferred().promise));

      syncRecoveryInBackground('passkey', REASON);
      await advance();

      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
      expect(phase()).toBe('running');
    });

    it('waits for the active MFA flow to end before syncing', async () => {
      mockActiveFlow = {};
      mockSync.mockResolvedValue(undefined);

      syncRecoveryInBackground('passkey', REASON);
      await advance();
      expect(mockSync).not.toHaveBeenCalled();

      mockActiveFlow = undefined;
      mockFlowListeners.forEach((listener) => listener());
      await advance();
      expect(mockSync).toHaveBeenCalledTimes(1);
    });

    it('runs one sync at a time', async () => {
      const first = deferred();
      mockSync.mockImplementationOnce(verifyThen(first.promise));
      mockSync.mockResolvedValueOnce(undefined);

      syncRecoveryInBackground('passkey', REASON);
      syncRecoveryInBackground('totp', REASON);
      await advance();
      expect(mockSync).toHaveBeenCalledTimes(1);

      first.resolve();
      await advance();
      expect(mockSync).toHaveBeenCalledTimes(2);
      expect(mockSync).toHaveBeenLastCalledWith('totp', expect.anything());
    });

    it('does nothing when recovery is disabled', async () => {
      mockIsEnabled.mockReturnValue(false);

      syncRecoveryInBackground('passkey', REASON);
      await advance(MODAL_SETTLE_MS);

      expect(mockSync).not.toHaveBeenCalled();
      expect(phase()).toBe('idle');
    });
  });

  describe('removePasskeyFromRecoveryWithProgress', () => {
    it('shows the update progress while the passkey is removed from recovery', async () => {
      const removal = deferred();
      mockRemove.mockImplementation(verifyThen(removal.promise));

      const result = removePasskeyFromRecoveryWithProgress('cred-1', REASON);
      await advance(MODAL_SETTLE_MS);

      expect(mockRemove).toHaveBeenCalledWith('cred-1', {
        verifyMfa: expect.any(Function),
      });
      expect(getRecoverySyncProgress()).toStrictEqual({
        phase: 'running',
        copy: 'update',
      });
      removal.resolve();
      await result;
      expect(phase()).toBe('idle');
    });

    it('verifies with the other active non-passkey methods when no session is active', async () => {
      mockGetVerificationToken.mockResolvedValue(null);
      mockVerifyOrEnroll.mockResolvedValue({ credentials: [] });
      mockSelectCredentials.mockReturnValue([
        { id: 'cred-1', type: 'passkey', status: 'active' },
        { id: 'totp', type: 'totp', status: 'active' },
        {
          id: 'email_otp',
          type: 'email_otp',
          status: 'pending',
          verified: false,
        },
      ]);
      mockRemove.mockImplementation(verifyThen(Promise.resolve()));

      const result = removePasskeyFromRecoveryWithProgress('cred-1', REASON);
      await advance(MODAL_SETTLE_MS * 2);
      await result;

      expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
        methods: ['totp'],
        verifyWith: ['totp'],
        reason: REASON,
      });
    });

    it('rejects and goes idle when the removal fails', async () => {
      const removalError = new Error('remove failed');
      mockRemove.mockRejectedValue(removalError);

      await expect(
        removePasskeyFromRecoveryWithProgress('cred-1', REASON),
      ).rejects.toBe(removalError);
      expect(phase()).toBe('idle');
    });

    it('does nothing when recovery is disabled', async () => {
      mockIsEnabled.mockReturnValue(false);

      await removePasskeyFromRecoveryWithProgress('cred-1', REASON);

      expect(mockRemove).not.toHaveBeenCalled();
    });
  });
});
