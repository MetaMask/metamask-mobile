import Engine from '../../../core/Engine';
import {
  createSocialLoginControllerAdapter,
  mobileMfaControllerAdapter,
} from './bindings';
import type { MfaControllerAdapter } from './engine/types';
import { registerMfaCredentialHooks, type MfaCredentialHooks } from './hooks';

jest.mock('../../../core/Engine', () => ({
  context: {
    AuthenticationController: {
      refreshEnrolledCredentials: jest.fn(),
      beginCredentialEnrollment: jest.fn(),
      completeCredentialEnrollment: jest.fn(),
      beginCredentialVerification: jest.fn(),
      completeCredentialVerification: jest.fn(),
      getVerificationToken: jest.fn(),
      clearVerificationSession: jest.fn(),
      refreshSocialLoginCredentials: jest.fn(),
      beginSocialLoginVerification: jest.fn(),
      completeSocialLoginVerification: jest.fn(),
    },
  },
}));

const controller = jest.mocked(Engine.context.AuthenticationController);
const reason = { operation: 'qa.test' };

describe('mobileMfaControllerAdapter', () => {
  it('forwards refreshEnrolledCredentials', async () => {
    controller.refreshEnrolledCredentials.mockResolvedValue([]);

    expect(
      await mobileMfaControllerAdapter.refreshEnrolledCredentials(),
    ).toStrictEqual([]);
  });

  it('forwards beginCredentialEnrollment with its request', async () => {
    const request = { type: 'email_otp' as const, email: 'a@b.co', reason };
    await mobileMfaControllerAdapter.beginCredentialEnrollment(request);

    expect(controller.beginCredentialEnrollment).toHaveBeenCalledWith(request);
  });

  it('forwards completeCredentialEnrollment with its request', async () => {
    const request = {
      flowId: 'flow',
      proof: { type: 'email_otp' as const, code: '123456' },
      reason,
    };
    await mobileMfaControllerAdapter.completeCredentialEnrollment(request);

    expect(controller.completeCredentialEnrollment).toHaveBeenCalledWith(
      request,
    );
  });

  it('forwards beginCredentialVerification with its request', async () => {
    const request = { type: 'passkey' as const, reason };
    await mobileMfaControllerAdapter.beginCredentialVerification(request);

    expect(controller.beginCredentialVerification).toHaveBeenCalledWith(
      request,
    );
  });

  it('forwards completeCredentialVerification with its request', async () => {
    const request = {
      flowId: 'flow',
      proof: { type: 'email_otp' as const, code: '123456' },
      reason,
    };
    await mobileMfaControllerAdapter.completeCredentialVerification(request);

    expect(controller.completeCredentialVerification).toHaveBeenCalledWith(
      request,
    );
  });

  it('forwards getVerificationToken with its request', async () => {
    controller.getVerificationToken.mockReturnValue(null);

    expect(
      await mobileMfaControllerAdapter.getVerificationToken({
        maxSessionAgeMs: 1000,
      }),
    ).toBeNull();
    expect(controller.getVerificationToken).toHaveBeenCalledWith({
      maxSessionAgeMs: 1000,
    });
  });

  it('forwards clearVerificationSession', async () => {
    await mobileMfaControllerAdapter.clearVerificationSession();

    expect(controller.clearVerificationSession).toHaveBeenCalled();
  });
});

describe('credential hooks', () => {
  const enrollRequest = {
    flowId: 'flow',
    proof: { type: 'email_otp' as const, code: '123456' },
    reason,
  };
  const passkeyChallenge = {
    type: 'passkey' as const,
    flowId: 'verify',
    expiresAt: 0,
    publicKey: { challenge: 'challenge' },
  };
  const flushAfterHooks = async (): Promise<void> => {
    await new Promise((resolve) => setImmediate(resolve));
  };
  let unregister: (() => void) | undefined;
  const setHooks = (hooks: MfaCredentialHooks): void => {
    unregister = registerMfaCredentialHooks('test', hooks);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    unregister?.();
    unregister = undefined;
  });

  it('runs beforeCompleteEnrollment before Auth enrolls', async () => {
    const order: string[] = [];
    setHooks({
      beforeCompleteEnrollment: async () => {
        order.push('before');
      },
    });
    controller.completeCredentialEnrollment.mockImplementation(async () => {
      order.push('auth');
      return [];
    });

    await mobileMfaControllerAdapter.completeCredentialEnrollment(
      enrollRequest,
    );

    expect(order).toStrictEqual(['before', 'auth']);
  });

  it('does not call Auth when beforeCompleteEnrollment rejects', async () => {
    const hookError = new Error('trust failed');
    setHooks({
      beforeCompleteEnrollment: jest.fn().mockRejectedValue(hookError),
    });

    await expect(
      mobileMfaControllerAdapter.completeCredentialEnrollment(enrollRequest),
    ).rejects.toBe(hookError);
    expect(controller.completeCredentialEnrollment).not.toHaveBeenCalled();
  });

  it('runs onCompleteEnrollmentFailed and rethrows Auth error when Auth rejects', async () => {
    const authError = new Error('auth failed');
    const onCompleteEnrollmentFailed = jest
      .fn()
      .mockRejectedValue(new Error('cleanup failed'));
    const afterCompleteEnrollment = jest.fn();
    setHooks({
      onCompleteEnrollmentFailed,
      afterCompleteEnrollment,
    });
    controller.completeCredentialEnrollment.mockRejectedValue(authError);

    await expect(
      mobileMfaControllerAdapter.completeCredentialEnrollment(enrollRequest),
    ).rejects.toBe(authError);
    await flushAfterHooks();
    expect(onCompleteEnrollmentFailed).toHaveBeenCalledWith(enrollRequest);
    expect(afterCompleteEnrollment).not.toHaveBeenCalled();
  });

  it('runs afterCompleteEnrollment after Auth enrolls, ignoring its errors', async () => {
    const credentials = [
      { id: 'totp', type: 'totp' as const, status: 'active' as const },
    ];
    const afterCompleteEnrollment = jest.fn(() => {
      throw new Error('sync failed');
    });
    setHooks({ afterCompleteEnrollment });
    controller.completeCredentialEnrollment.mockResolvedValue(credentials);

    const result =
      await mobileMfaControllerAdapter.completeCredentialEnrollment(
        enrollRequest,
      );
    await flushAfterHooks();

    expect(result).toBe(credentials);
    expect(afterCompleteEnrollment).toHaveBeenCalledWith(enrollRequest);
  });

  it.each([
    ['refuses', () => true],
    [
      'throws on',
      () => {
        throw new Error('undecodable');
      },
    ],
  ])(
    'fails verification with invalid_response when the hook %s the challenge',
    async (_name, isVerificationChallengeRefused) => {
      setHooks({ isVerificationChallengeRefused });
      controller.beginCredentialVerification.mockResolvedValue(
        passkeyChallenge,
      );

      await expect(
        mobileMfaControllerAdapter.beginCredentialVerification({
          type: 'passkey',
          reason,
        }),
      ).rejects.toMatchObject({ mfaCode: 'invalid_response' });
    },
  );

  it('returns the challenge the hook accepts', async () => {
    const isVerificationChallengeRefused = jest.fn(() => false);
    setHooks({ isVerificationChallengeRefused });
    controller.beginCredentialVerification.mockResolvedValue(passkeyChallenge);

    expect(
      await mobileMfaControllerAdapter.beginCredentialVerification({
        type: 'passkey',
        reason,
      }),
    ).toBe(passkeyChallenge);
    expect(isVerificationChallengeRefused).toHaveBeenCalledWith(
      passkeyChallenge,
    );
  });

  it('checks social-login verification challenges too', async () => {
    setHooks({ isVerificationChallengeRefused: () => true });
    controller.beginSocialLoginVerification.mockResolvedValue(passkeyChallenge);

    await expect(
      createSocialLoginControllerAdapter().beginCredentialVerification({
        type: 'passkey',
        reason,
      }),
    ).rejects.toMatchObject({ mfaCode: 'invalid_response' });
  });
});

describe('createSocialLoginControllerAdapter', () => {
  let socialLoginControllerAdapter: MfaControllerAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    socialLoginControllerAdapter = createSocialLoginControllerAdapter();
  });

  it('forwards refreshEnrolledCredentials to the locked-only refresh', async () => {
    controller.refreshSocialLoginCredentials.mockResolvedValue([]);

    const result =
      await socialLoginControllerAdapter.refreshEnrolledCredentials();

    expect(result).toStrictEqual([]);
    expect(controller.refreshEnrolledCredentials).not.toHaveBeenCalled();
  });

  it('forwards beginCredentialVerification to the social method', async () => {
    const request = { type: 'passkey' as const, reason };

    await socialLoginControllerAdapter.beginCredentialVerification(request);

    expect(controller.beginSocialLoginVerification).toHaveBeenCalledWith(
      request,
    );
    expect(controller.beginCredentialVerification).not.toHaveBeenCalled();
  });

  it('forwards completeCredentialVerification to the social method', async () => {
    const request = {
      flowId: 'flow',
      proof: { type: 'email_otp' as const, code: '123456' },
      reason,
    };

    await socialLoginControllerAdapter.completeCredentialVerification(request);

    expect(controller.completeSocialLoginVerification).toHaveBeenCalledWith(
      request,
    );
    expect(controller.completeCredentialVerification).not.toHaveBeenCalled();
  });

  it('rejects beginCredentialEnrollment', async () => {
    const result = socialLoginControllerAdapter.beginCredentialEnrollment({
      type: 'email_otp',
      email: 'a@b.co',
      reason,
    });

    await expect(result).rejects.toMatchObject({ mfaCode: 'invalid_request' });
    expect(controller.beginCredentialEnrollment).not.toHaveBeenCalled();
  });

  it('rejects completeCredentialEnrollment', async () => {
    const result = socialLoginControllerAdapter.completeCredentialEnrollment({
      flowId: 'flow',
      proof: { type: 'email_otp', code: '123456' },
      reason,
    });

    await expect(result).rejects.toMatchObject({ mfaCode: 'invalid_request' });
    expect(controller.completeCredentialEnrollment).not.toHaveBeenCalled();
  });

  describe('verification token', () => {
    const NOW = 1_800_000_000_000;
    const token = {
      accessToken: 'token',
      expiresIn: 900,
      obtainedAt: NOW,
      claims: { sub: 'profile', amr: ['email_otp'], exp: NOW / 1000 + 900 },
    };
    const completeRequest = {
      flowId: 'flow',
      proof: { type: 'email_otp' as const, code: '123456' },
      reason,
    };
    let nowSpy: jest.SpyInstance<number, []>;

    beforeEach(() => {
      // Created per test: the Jest config may restore spies between tests.
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
      controller.completeSocialLoginVerification.mockResolvedValue(token);
    });

    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('has none before a verification completes', async () => {
      expect(
        await socialLoginControllerAdapter.getVerificationToken(),
      ).toBeNull();
      expect(controller.getVerificationToken).not.toHaveBeenCalled();
    });

    it('returns the token a completed verification earned, without asking the controller', async () => {
      await socialLoginControllerAdapter.completeCredentialVerification(
        completeRequest,
      );

      expect(await socialLoginControllerAdapter.getVerificationToken()).toBe(
        token,
      );
      expect(controller.getVerificationToken).not.toHaveBeenCalled();
      expect(controller.completeSocialLoginVerification).toHaveBeenCalledTimes(
        1,
      );
    });

    it('drops the token once it has expired', async () => {
      await socialLoginControllerAdapter.completeCredentialVerification(
        completeRequest,
      );
      nowSpy.mockReturnValue(NOW + token.expiresIn * 1000);

      expect(
        await socialLoginControllerAdapter.getVerificationToken(),
      ).toBeNull();
    });

    it('applies the caller max session age without dropping the token', async () => {
      await socialLoginControllerAdapter.completeCredentialVerification(
        completeRequest,
      );
      nowSpy.mockReturnValue(NOW + 5000);

      expect(
        await socialLoginControllerAdapter.getVerificationToken({
          maxSessionAgeMs: 5000,
        }),
      ).toBeNull();
      expect(
        await socialLoginControllerAdapter.getVerificationToken({
          maxSessionAgeMs: 5001,
        }),
      ).toBe(token);
    });

    it('forgets the token when the session is cleared', async () => {
      await socialLoginControllerAdapter.completeCredentialVerification(
        completeRequest,
      );

      await socialLoginControllerAdapter.clearVerificationSession();

      expect(
        await socialLoginControllerAdapter.getVerificationToken(),
      ).toBeNull();
      expect(controller.clearVerificationSession).not.toHaveBeenCalled();
    });

    it('does not share a token with another adapter', async () => {
      await socialLoginControllerAdapter.completeCredentialVerification(
        completeRequest,
      );

      expect(
        await createSocialLoginControllerAdapter().getVerificationToken(),
      ).toBeNull();
    });
  });
});
