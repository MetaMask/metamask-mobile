import { renderHook } from '@testing-library/react-native';
import { mobileMfaControllerAdapter } from '../../../../../util/identity/mfa/bindings';
import type { MfaControllerAdapter } from '../../../../../util/identity/mfa/engine/types';
import {
  createKalshiMfaSession,
  useKalshiMfa,
  type KalshiMfaSession,
} from './useKalshiMfa';

const mockVerifyOrEnroll = jest.fn();

jest.mock('../../../../../util/identity/mfa', () => ({
  useMfa: () => ({ verifyOrEnroll: mockVerifyOrEnroll }),
}));

jest.mock('../../../../../util/identity/mfa/bindings', () => ({
  mobileMfaControllerAdapter: {
    refreshEnrolledCredentials: jest.fn(),
    completeCredentialEnrollment: jest.fn(),
    completeCredentialVerification: jest.fn(),
  },
}));

const metaMaskController = jest.mocked(mobileMfaControllerAdapter);

/**
 * Runs `verify` and returns the controller it handed to MetaMask MFA.
 *
 * @param session - The session the controller saves codes to.
 * @returns The controller passed to `verifyOrEnroll`.
 */
const getFlowController = async (
  session: KalshiMfaSession,
): Promise<MfaControllerAdapter> => {
  const { result } = renderHook(() => useKalshiMfa(session));
  await result.current.verify();
  return mockVerifyOrEnroll.mock.calls[0][0].controller;
};

const reason = { operation: 'ukyc.kalshi.verifyEmail' };

describe('useKalshiMfa', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [{ type: 'email_otp', email: 'ann@example.com' }],
    });
  });

  it('asks MetaMask for an email confirmation and keeps the token and email', async () => {
    const session = createKalshiMfaSession();
    const { result } = renderHook(() => useKalshiMfa(session));

    await expect(result.current.verify()).resolves.toBe('aal2');

    expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
      methods: ['email_otp'],
      verifyWith: 'email_otp',
      reason: { operation: 'ukyc.kalshi.verifyEmail', presentation: 'card' },
      controller: expect.objectContaining({
        refreshEnrolledCredentials:
          metaMaskController.refreshEnrolledCredentials,
      }),
    });
    expect(session.getToken()).toBe('aal2');
    expect(session.getEmail()).toBe('ann@example.com');
  });

  it('keeps the email code MetaMask accepts', async () => {
    metaMaskController.completeCredentialVerification.mockResolvedValue(
      {} as Awaited<
        ReturnType<MfaControllerAdapter['completeCredentialVerification']>
      >,
    );
    const session = createKalshiMfaSession();
    const controller = await getFlowController(session);

    await controller.completeCredentialVerification({
      flowId: 'flow-1',
      proof: { type: 'email_otp', code: '111111' },
      reason,
    });

    expect(
      metaMaskController.completeCredentialVerification,
    ).toHaveBeenCalledWith({
      flowId: 'flow-1',
      proof: { type: 'email_otp', code: '111111' },
      reason,
    });
    expect(session.getMetaMaskCode()).toBe('111111');
  });

  it('keeps the email code MetaMask accepts while setting up email', async () => {
    metaMaskController.completeCredentialEnrollment.mockResolvedValue([]);
    const session = createKalshiMfaSession();
    const controller = await getFlowController(session);

    await controller.completeCredentialEnrollment({
      flowId: 'flow-1',
      proof: { type: 'email_otp', code: '222222' },
      reason,
    });

    expect(session.getMetaMaskCode()).toBe('222222');
  });

  it('does not keep a code MetaMask refuses', async () => {
    metaMaskController.completeCredentialVerification.mockRejectedValue(
      new Error('otp_incorrect'),
    );
    const session = createKalshiMfaSession();
    const controller = await getFlowController(session);

    await expect(
      controller.completeCredentialVerification({
        flowId: 'flow-1',
        proof: { type: 'email_otp', code: '000000' },
        reason,
      }),
    ).rejects.toThrow('otp_incorrect');

    expect(session.getMetaMaskCode()).toBeUndefined();
  });

  it('does not keep an authenticator app code', async () => {
    metaMaskController.completeCredentialVerification.mockResolvedValue(
      {} as Awaited<
        ReturnType<MfaControllerAdapter['completeCredentialVerification']>
      >,
    );
    const session = createKalshiMfaSession();
    const controller = await getFlowController(session);

    await controller.completeCredentialVerification({
      flowId: 'flow-1',
      proof: { type: 'totp', code: '654321' },
      reason,
    });

    expect(session.getMetaMaskCode()).toBeUndefined();
  });

  it('keeps the earlier MetaMask code when MetaMask confirms without a new one', async () => {
    const session = createKalshiMfaSession();
    session.setMetaMaskCode('111111');
    const { result } = renderHook(() => useKalshiMfa(session));

    await result.current.verify();

    expect(session.getMetaMaskCode()).toBe('111111');
  });

  it('keeps an email the user already chose', async () => {
    const session = createKalshiMfaSession();
    session.setEmail('typed@example.com');
    const { result } = renderHook(() => useKalshiMfa(session));

    await result.current.verify();

    expect(session.getEmail()).toBe('typed@example.com');
  });

  it('uses the held token without asking MetaMask again', async () => {
    const session = createKalshiMfaSession();
    session.setToken('held');
    const { result } = renderHook(() => useKalshiMfa(session));

    await expect(result.current.ensureToken()).resolves.toBe('held');

    expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
  });

  it('asks MetaMask again when no token is held', async () => {
    const session = createKalshiMfaSession();
    const { result } = renderHook(() => useKalshiMfa(session));

    await expect(result.current.ensureToken()).resolves.toBe('aal2');

    expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
  });

  it('says so when MetaMask returns no token', async () => {
    mockVerifyOrEnroll.mockResolvedValue({});
    const session = createKalshiMfaSession();
    const { result } = renderHook(() => useKalshiMfa(session));

    await expect(result.current.verify()).rejects.toThrow(
      'MetaMask couldn’t confirm your email.',
    );
    expect(session.getToken()).toBeUndefined();
  });
});
