import type {
  CompleteEnrollmentRequest,
  VerificationChallenge,
} from '@metamask/profile-sync-controller/sdk';
import Logger from '../../Logger';
import {
  completeEnrollmentWithHooks,
  isVerificationChallengeRefusedByHooks,
  registerMfaCredentialHooks,
  runBeforeRemoveCredentialHooks,
  type MfaCredentialHooks,
} from './hooks';

const request: CompleteEnrollmentRequest = {
  flowId: 'flow',
  proof: { type: 'totp', code: '123456' },
  reason: { operation: 'settings.addAuthenticatorApp' },
};
const challenge = {
  type: 'passkey',
  flowId: 'verify',
  expiresAt: 0,
  publicKey: { challenge: 'challenge' },
} as VerificationChallenge;
const credential = {
  id: 'cred-1',
  type: 'passkey' as const,
  status: 'active' as const,
};
const reason = { operation: 'settings.removePasskey' };

const unregisters: (() => void)[] = [];
const register = (id: string, hooks: MfaCredentialHooks): void => {
  unregisters.push(registerMfaCredentialHooks(id, hooks));
};

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
};

describe('MFA credential hooks', () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    unregisters.splice(0).forEach((unregister) => unregister());
    errorSpy.mockRestore();
  });

  describe('registerMfaCredentialHooks', () => {
    it('refuses a second registration under the same id', () => {
      register('feature', {});

      expect(() => registerMfaCredentialHooks('feature', {})).toThrow(
        'MFA credential hooks are already registered for feature',
      );
    });

    it('stops calling hooks once they are unregistered', async () => {
      const beforeRemoveCredential = jest.fn(async () => undefined);
      const unregister = registerMfaCredentialHooks('feature', {
        beforeRemoveCredential,
      });

      unregister();
      await runBeforeRemoveCredentialHooks(credential, reason);

      expect(beforeRemoveCredential).not.toHaveBeenCalled();
    });

    it('lets the id be registered again after unregistering', () => {
      const unregister = registerMfaCredentialHooks('feature', {});
      unregister();

      expect(() => register('feature', {})).not.toThrow();
    });
  });

  describe('completeEnrollmentWithHooks', () => {
    it('runs every feature before Auth, in registration order', async () => {
      const order: string[] = [];
      register('first', {
        beforeCompleteEnrollment: async () => {
          order.push('first');
        },
      });
      register('second', {
        beforeCompleteEnrollment: async () => {
          order.push('second');
        },
      });

      const result = await completeEnrollmentWithHooks(request, async () => {
        order.push('auth');
        return 'enrolled';
      });

      expect(result).toBe('enrolled');
      expect(order).toStrictEqual(['first', 'second', 'auth']);
    });

    it('stops at the first rejection and rolls back only the features that accepted', async () => {
      const hookError = new Error('second refused');
      const firstFailed = jest.fn(async () => undefined);
      const secondFailed = jest.fn(async () => undefined);
      const thirdBefore = jest.fn(async () => undefined);
      const complete = jest.fn(async () => 'enrolled');
      register('first', {
        beforeCompleteEnrollment: async () => undefined,
        onCompleteEnrollmentFailed: firstFailed,
      });
      register('second', {
        beforeCompleteEnrollment: jest.fn().mockRejectedValue(hookError),
        onCompleteEnrollmentFailed: secondFailed,
      });
      register('third', { beforeCompleteEnrollment: thirdBefore });

      await expect(completeEnrollmentWithHooks(request, complete)).rejects.toBe(
        hookError,
      );

      expect(firstFailed).toHaveBeenCalledWith(request);
      expect(secondFailed).not.toHaveBeenCalled();
      expect(thirdBefore).not.toHaveBeenCalled();
      expect(complete).not.toHaveBeenCalled();
    });

    it('rolls back every feature and rethrows Auth error when Auth rejects', async () => {
      const authError = new Error('auth failed');
      const cleanupError = new Error('cleanup failed');
      const firstFailed = jest.fn().mockRejectedValue(cleanupError);
      const secondFailed = jest.fn(async () => undefined);
      const afterCompleteEnrollment = jest.fn();
      register('first', { onCompleteEnrollmentFailed: firstFailed });
      register('second', {
        onCompleteEnrollmentFailed: secondFailed,
        afterCompleteEnrollment,
      });

      await expect(
        completeEnrollmentWithHooks(request, async () => {
          throw authError;
        }),
      ).rejects.toBe(authError);
      await flush();

      expect(firstFailed).toHaveBeenCalledWith(request);
      expect(secondFailed).toHaveBeenCalledWith(request);
      expect(afterCompleteEnrollment).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(cleanupError, {
        tags: { feature: 'mfa', mfaHooks: 'first' },
      });
    });

    it('runs every after hook once Auth enrolls, reporting a failure without affecting the others', async () => {
      const afterError = new Error('first failed');
      const secondAfter = jest.fn();
      register('first', {
        afterCompleteEnrollment: () => {
          throw afterError;
        },
      });
      register('second', { afterCompleteEnrollment: secondAfter });

      const result = await completeEnrollmentWithHooks(
        request,
        async () => 'enrolled',
      );
      await flush();

      expect(result).toBe('enrolled');
      expect(secondAfter).toHaveBeenCalledWith(request);
      expect(errorSpy).toHaveBeenCalledWith(afterError, {
        tags: { feature: 'mfa', mfaHooks: 'first' },
      });
    });

    it('does not await the after hooks', async () => {
      register('feature', {
        afterCompleteEnrollment: () => {
          // A long side effect the flow must not wait for.
          new Promise(() => undefined).catch(() => undefined);
        },
      });

      await expect(
        completeEnrollmentWithHooks(request, async () => 'enrolled'),
      ).resolves.toBe('enrolled');
    });
  });

  describe('runBeforeRemoveCredentialHooks', () => {
    it('runs every feature in registration order', async () => {
      const order: string[] = [];
      register('first', {
        beforeRemoveCredential: async () => {
          order.push('first');
        },
      });
      register('second', {
        beforeRemoveCredential: async () => {
          order.push('second');
        },
      });

      await runBeforeRemoveCredentialHooks(credential, reason);

      expect(order).toStrictEqual(['first', 'second']);
    });

    it('stops at the first rejection and rethrows it', async () => {
      const hookError = new Error('first refused');
      const secondBefore = jest.fn(async () => undefined);
      register('first', {
        beforeRemoveCredential: jest.fn().mockRejectedValue(hookError),
      });
      register('second', { beforeRemoveCredential: secondBefore });

      await expect(
        runBeforeRemoveCredentialHooks(credential, reason),
      ).rejects.toBe(hookError);
      expect(secondBefore).not.toHaveBeenCalled();
    });
  });

  describe('isVerificationChallengeRefusedByHooks', () => {
    it('accepts a challenge when no feature is registered', () => {
      expect(isVerificationChallengeRefusedByHooks(challenge)).toBe(false);
    });

    it('accepts a challenge every feature accepts', () => {
      register('first', { isVerificationChallengeRefused: () => false });
      register('second', {});

      expect(isVerificationChallengeRefusedByHooks(challenge)).toBe(false);
    });

    it('refuses a challenge when any feature refuses it, whatever the order', () => {
      register('first', { isVerificationChallengeRefused: () => true });
      register('second', { isVerificationChallengeRefused: () => false });

      expect(isVerificationChallengeRefusedByHooks(challenge)).toBe(true);
    });

    it('refuses a challenge a feature throws on', () => {
      register('feature', {
        isVerificationChallengeRefused: () => {
          throw new Error('undecodable');
        },
      });

      expect(isVerificationChallengeRefusedByHooks(challenge)).toBe(true);
    });
  });
});
