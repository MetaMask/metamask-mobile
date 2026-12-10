import { renderHook } from '@testing-library/react-native';
import { createKalshiMfaSession, useKalshiMfa } from './useKalshiMfa';

const mockVerifyOrEnroll = jest.fn();

jest.mock('../../../../../util/identity/mfa', () => ({
  useMfa: () => ({ verifyOrEnroll: mockVerifyOrEnroll }),
}));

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
    });
    expect(session.getToken()).toBe('aal2');
    expect(session.getEmail()).toBe('ann@example.com');
  });

  it('keeps the email code MetaMask accepted', async () => {
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [],
      emailCode: '111111',
    });
    const session = createKalshiMfaSession();
    const { result } = renderHook(() => useKalshiMfa(session));

    await result.current.verify();

    expect(session.getMetaMaskCode()).toBe('111111');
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
