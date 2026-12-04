import type { MfaRecoveryControllerMessenger } from '@metamask/mfa-recovery-controller';
import type {
  MfaApproval,
  RequestSocialLoginMfaApprovalRequest,
  VerificationToken,
} from '@metamask/profile-sync-controller/sdk';
import { withLockedApprovalFallback } from './lockedApprovalMessenger';
import { lockedVerificationScope } from './lockedVerificationScope';

jest.mock('./lockedVerificationScope', () => ({
  lockedVerificationScope: { current: jest.fn() },
}));

/** The wrapped messenger, typed loosely so tests can pass any action and params. */
interface LooseMessenger {
  call: (action: string, ...params: unknown[]) => unknown;
  subscribe: (...args: unknown[]) => unknown;
}

const VERIFICATION_TOKEN: VerificationToken = {
  accessToken: 'verification-token',
  expiresIn: 300,
  obtainedAt: 1_700_000_000_000,
  claims: { sub: 'user-id', amr: ['totp'], exp: 1_700_000_300 },
};

const requestSocialLoginMfaApproval = jest.fn<
  Promise<MfaApproval>,
  [RequestSocialLoginMfaApprovalRequest]
>();

const wrapMessenger = (
  target: MfaRecoveryControllerMessenger,
): LooseMessenger =>
  withLockedApprovalFallback(
    target,
    requestSocialLoginMfaApproval,
  ) as unknown as LooseMessenger;

const APPROVAL = 'AuthenticationController:requestMfaApproval';
const REQUEST = {
  requestHash: '0xabc',
  audiences: ['toprf-audience'],
  requireVerification: true,
  includeIdentifiers: true,
  reason: { operation: 'mfa_recovery' },
};

function createTarget(): {
  target: MfaRecoveryControllerMessenger;
  call: jest.Mock;
  subscribe: jest.Mock;
} {
  const call = jest.fn().mockResolvedValue('real-result');
  const subscribe = jest.fn();
  const target = {
    call,
    subscribe,
  } as unknown as MfaRecoveryControllerMessenger;
  return { target, call, subscribe };
}

describe('withLockedApprovalFallback', () => {
  beforeEach(() => {
    jest.mocked(lockedVerificationScope.current).mockReset();
    requestSocialLoginMfaApproval.mockReset();
  });

  it('routes the approval through requestSocialLoginMfaApproval with the locked verification token while a recovery read runs', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    requestSocialLoginMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
      identifiers: [],
    });
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(messenger.call(APPROVAL, REQUEST)).resolves.toStrictEqual({
      approval: 'approval-jwt',
      expiresIn: 300,
      identifiers: [],
    });

    expect(requestSocialLoginMfaApproval).toHaveBeenCalledWith({
      requestHash: '0xabc',
      audiences: ['toprf-audience'],
      verificationToken: VERIFICATION_TOKEN,
      includeIdentifiers: true,
      reason: { operation: 'mfa_recovery' },
    });
    expect(call).not.toHaveBeenCalled();
  });

  it('treats a missing includeIdentifiers as false and defaults missing reason', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    requestSocialLoginMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
    });
    const { target } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, {
        requestHash: '0xabc',
        audiences: ['a'],
        requireVerification: true,
      }),
    ).resolves.toStrictEqual({ approval: 'approval-jwt', expiresIn: 300 });

    expect(requestSocialLoginMfaApproval).toHaveBeenCalledWith({
      requestHash: '0xabc',
      audiences: ['a'],
      verificationToken: VERIFICATION_TOKEN,
      includeIdentifiers: false,
      reason: { operation: 'mfa_recovery' },
    });
  });

  it('passes approvals through to the real messenger when no locked token is active', async () => {
    jest.mocked(lockedVerificationScope.current).mockReturnValue(null);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(messenger.call(APPROVAL, REQUEST)).resolves.toBe(
      'real-result',
    );

    expect(call).toHaveBeenCalledWith(APPROVAL, REQUEST);
    expect(requestSocialLoginMfaApproval).not.toHaveBeenCalled();
  });

  it('answers a read-only approval that does not require verification with the locked token', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    requestSocialLoginMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
      identifiers: [],
    });
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, {
        requestHash: '0xdef',
        audiences: ['toprf-audience'],
        requireVerification: false,
        includeIdentifiers: true,
      }),
    ).resolves.toStrictEqual({
      approval: 'approval-jwt',
      expiresIn: 300,
      identifiers: [],
    });

    expect(requestSocialLoginMfaApproval).toHaveBeenCalledWith({
      requestHash: '0xdef',
      audiences: ['toprf-audience'],
      verificationToken: VERIFICATION_TOKEN,
      includeIdentifiers: true,
      reason: { operation: 'mfa_recovery' },
    });
    expect(call).not.toHaveBeenCalled();
  });

  it('answers an approval without requireVerification with the locked token', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    requestSocialLoginMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
    });
    const { target } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, {
        requestHash: '0xabc',
        audiences: ['a'],
      }),
    ).resolves.toStrictEqual({ approval: 'approval-jwt', expiresIn: 300 });

    expect(requestSocialLoginMfaApproval).toHaveBeenCalledWith(
      expect.objectContaining({ includeIdentifiers: false }),
    );
  });

  it('rejects an approval request without a string requestHash, without calling the approval', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, { audiences: ['a'], requireVerification: true }),
    ).rejects.toThrow('Invalid locked approval request');

    expect(requestSocialLoginMfaApproval).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });

  it('rejects an approval request without an audiences array, without calling the approval', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, { requestHash: '0xabc' }),
    ).rejects.toThrow('Invalid locked approval request');

    expect(requestSocialLoginMfaApproval).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });

  it('rejects a missing approval request', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(messenger.call(APPROVAL)).rejects.toThrow(
      'Invalid locked approval request',
    );

    expect(requestSocialLoginMfaApproval).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });

  it('passes other actions through even while a locked token is active', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue(VERIFICATION_TOKEN);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call('AuthenticationController:refreshCanonicalProfileId'),
    ).resolves.toBe('real-result');

    expect(call).toHaveBeenCalledWith(
      'AuthenticationController:refreshCanonicalProfileId',
    );
    expect(requestSocialLoginMfaApproval).not.toHaveBeenCalled();
  });

  it('forwards other messenger methods to the real messenger', () => {
    const { target, subscribe } = createTarget();
    const messenger = wrapMessenger(target);
    const listener = jest.fn();

    messenger.subscribe('SomeController:stateChange', listener);

    expect(subscribe).toHaveBeenCalledWith(
      'SomeController:stateChange',
      listener,
    );
  });
});
