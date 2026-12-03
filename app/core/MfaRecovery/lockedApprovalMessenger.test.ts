import type { MfaRecoveryControllerMessenger } from '@metamask/mfa-recovery-controller';
import { withLockedApprovalFallback } from './lockedApprovalMessenger';
import { requestLockedApproval } from './lockedApproval';
import { lockedVerificationScope } from './lockedVerificationScope';

jest.mock('./lockedApproval', () => ({
  requestLockedApproval: jest.fn(),
}));
jest.mock('./lockedVerificationScope', () => ({
  lockedVerificationScope: { current: jest.fn() },
}));

/** The wrapped messenger, typed loosely so tests can pass any action and params. */
interface LooseMessenger {
  call: (action: string, ...params: unknown[]) => unknown;
  subscribe: (...args: unknown[]) => unknown;
}

const wrapMessenger = (
  target: MfaRecoveryControllerMessenger,
): LooseMessenger =>
  withLockedApprovalFallback(target) as unknown as LooseMessenger;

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
    jest.mocked(requestLockedApproval).mockReset();
  });

  it('answers the approval with the locked verification token while a recovery read runs', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue('verification-token');
    jest.mocked(requestLockedApproval).mockResolvedValue({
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

    expect(requestLockedApproval).toHaveBeenCalledWith({
      accessToken: 'verification-token',
      requestHash: '0xabc',
      audiences: ['toprf-audience'],
      includeIdentifiers: true,
    });
    expect(call).not.toHaveBeenCalled();
  });

  it('treats a missing includeIdentifiers as false', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue('verification-token');
    jest.mocked(requestLockedApproval).mockResolvedValue({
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

    expect(requestLockedApproval).toHaveBeenCalledWith(
      expect.objectContaining({ includeIdentifiers: false }),
    );
  });

  it('passes approvals through to the real messenger when no locked token is active', async () => {
    jest.mocked(lockedVerificationScope.current).mockReturnValue(null);
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(messenger.call(APPROVAL, REQUEST)).resolves.toBe(
      'real-result',
    );

    expect(call).toHaveBeenCalledWith(APPROVAL, REQUEST);
    expect(requestLockedApproval).not.toHaveBeenCalled();
  });

  it('rejects an approval that does not require verification, without calling the approval', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue('verification-token');
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call(APPROVAL, { ...REQUEST, requireVerification: false }),
    ).rejects.toThrow('Invalid locked approval request');

    expect(requestLockedApproval).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });

  it('rejects a missing approval request', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue('verification-token');
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(messenger.call(APPROVAL)).rejects.toThrow(
      'Invalid locked approval request',
    );

    expect(requestLockedApproval).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });

  it('passes other actions through even while a locked token is active', async () => {
    jest
      .mocked(lockedVerificationScope.current)
      .mockReturnValue('verification-token');
    const { target, call } = createTarget();
    const messenger = wrapMessenger(target);

    await expect(
      messenger.call('AuthenticationController:refreshCanonicalProfileId'),
    ).resolves.toBe('real-result');

    expect(call).toHaveBeenCalledWith(
      'AuthenticationController:refreshCanonicalProfileId',
    );
    expect(requestLockedApproval).not.toHaveBeenCalled();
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
