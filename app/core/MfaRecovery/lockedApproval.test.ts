import { JwtBearerAuth } from '@metamask/profile-sync-controller/sdk';
import {
  getActiveLockedVerificationToken,
  mintLockedAal2Token,
  requestLockedApproval,
  withLockedVerificationToken,
} from './lockedApproval';

const mockRequestMfaApproval = jest.fn();

jest.mock('@metamask/profile-sync-controller/sdk', () => ({
  AuthType: { SRP: 'srp', SiWE: 'siwe' },
  Platform: { MOBILE: 'mobile' },
  JwtBearerAuth: jest.fn(),
}));
jest.mock('../apiEnv', () => ({ authEnv: (): string => 'dev' }));

const REQUEST = {
  accessToken: 'verification-token',
  requestHash: '0xabc',
  audience: 'toprf-aal2-audience',
};

describe('mintLockedAal2Token', () => {
  beforeEach(() => {
    mockRequestMfaApproval.mockReset();
    jest.mocked(JwtBearerAuth).mockImplementation(
      () =>
        ({
          requestMfaApproval: mockRequestMfaApproval,
        }) as unknown as JwtBearerAuth,
    );
  });

  it('sends the approval with the verification token as bearer and returns the approval JWT', async () => {
    mockRequestMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
    });

    await expect(mintLockedAal2Token(REQUEST)).resolves.toBe('approval-jwt');

    expect(mockRequestMfaApproval).toHaveBeenCalledWith(
      {
        request_hash: '0xabc',
        audiences: ['toprf-aal2-audience'],
        include_identifiers: false,
      },
      { accessToken: 'verification-token' },
    );
  });

  it('builds the client for the auth environment with login and signing hooks that reject', async () => {
    mockRequestMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
    });

    await mintLockedAal2Token(REQUEST);

    expect(JwtBearerAuth).toHaveBeenCalledWith(
      { env: 'dev', platform: 'mobile', type: 'srp' },
      expect.any(Object),
    );
    const [, options] = jest.mocked(JwtBearerAuth).mock.calls[0];
    const hooks = options as unknown as {
      signing: { signMessage: () => Promise<string> };
      storage: { getLoginResponse: () => Promise<unknown> };
    };
    await expect(hooks.signing.signMessage()).rejects.toThrow(
      'Not used by the locked approval request',
    );
    await expect(hooks.storage.getLoginResponse()).rejects.toThrow(
      'Not used by the locked approval request',
    );
  });

  it('rejects when the server refuses the approval', async () => {
    mockRequestMfaApproval.mockRejectedValue(new Error('aal2_required'));

    await expect(mintLockedAal2Token(REQUEST)).rejects.toThrow('aal2_required');
  });

  it('returns the identifiers when requested', async () => {
    mockRequestMfaApproval.mockResolvedValue({
      approval: 'approval-jwt',
      expiresIn: 300,
      identifiers: [{ type: 'social', value: 'user@example.com' }],
    });

    await expect(
      requestLockedApproval({
        accessToken: 'verification-token',
        requestHash: '0xabc',
        audiences: ['a', 'b'],
        includeIdentifiers: true,
      }),
    ).resolves.toMatchObject({
      approval: 'approval-jwt',
      identifiers: [{ type: 'social', value: 'user@example.com' }],
    });

    expect(mockRequestMfaApproval).toHaveBeenCalledWith(
      {
        request_hash: '0xabc',
        audiences: ['a', 'b'],
        include_identifiers: true,
      },
      { accessToken: 'verification-token' },
    );
  });
});

describe('withLockedVerificationToken', () => {
  it('exposes the token only while the work runs', async () => {
    let seenDuringWork: string | null = null;

    await withLockedVerificationToken('verification-token', async () => {
      seenDuringWork = getActiveLockedVerificationToken();
    });

    expect(seenDuringWork).toBe('verification-token');
    expect(getActiveLockedVerificationToken()).toBeNull();
  });

  it('clears the token and rethrows when the work fails', async () => {
    await expect(
      withLockedVerificationToken('verification-token', async () => {
        throw new Error('read failed');
      }),
    ).rejects.toThrow('read failed');

    expect(getActiveLockedVerificationToken()).toBeNull();
  });
});
