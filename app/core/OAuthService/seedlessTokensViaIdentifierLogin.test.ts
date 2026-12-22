import { AuthConnection } from './OAuthInterface';
import Engine from '../Engine';
import { getSeedlessTokensViaIdentifierLogin } from './seedlessTokensViaIdentifierLogin';
import { MfaRecoveryError } from '@metamask/mfa-recovery-controller';
import { getIdentifierLoginParentTraceContext } from './identifierLoginTraceContext';
import { getIdentifierLoginErrorCategory } from './socialLoginAnalytics';
import type { TraceContext } from '../../util/trace';

jest.mock('../Engine', () => ({
  context: {
    MfaRecoveryController: {
      authenticateIdentifier: jest.fn(),
    },
  },
}));

/**
 * Preview package is not on EngineContext in CI. Tests mock it on context and
 * cast the same way production unlock code does.
 */
const getMockMfaRecoveryController = () => {
  const controller = (
    Engine.context as unknown as {
      MfaRecoveryController?: {
        authenticateIdentifier: jest.Mock;
      };
    }
  ).MfaRecoveryController;
  if (!controller) {
    throw new Error('Expected MfaRecoveryController mock on Engine.context');
  }
  return controller;
};

const seedlessAuthData = {
  idTokens: ['auth-jwt'],
  accessToken: 'access',
  metadataAccessToken: 'metadata',
  refreshToken: 'refresh',
  revokeToken: 'revoke',
  authConnection: AuthConnection.Apple,
  authConnectionId: 'ios-apple',
  userId: 'auth-sub',
  socialLoginEmail: 'a@b.com',
};

const keyBoundSessionFields = {
  token: {},
  proofPrivateKey: new Uint8Array(32),
  requestId: 'req',
  ephemeralPrivateKey: new Uint8Array(32),
  pkE: new Uint8Array(32),
};

/** seedlessAuthData lives on the IdentifierSession. */
const sessionWithSeedless = (
  data: typeof seedlessAuthData | object = seedlessAuthData,
) => ({
  ...keyBoundSessionFields,
  seedlessAuthData: data,
});

describe('getSeedlessTokensViaIdentifierLogin', () => {
  const authConnection = AuthConnection.Apple;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls authenticateIdentifier once and maps the seedless tokens to an auth response', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless(),
    );

    const result = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
      expectedSeedlessUserId: 'auth-sub',
    });

    expect(
      getMockMfaRecoveryController().authenticateIdentifier,
    ).toHaveBeenCalledTimes(1);
    expect(
      getMockMfaRecoveryController().authenticateIdentifier,
    ).toHaveBeenCalledWith({
      type: 'social',
      namespace: 'https://appleid.apple.com',
      value: '',
      verifier: null,
    });
    expect(result.authResponse).toEqual({
      id_token: 'auth-jwt',
      access_token: 'access',
      metadata_access_token: 'metadata',
      refresh_token: 'refresh',
      revoke_token: 'revoke',
      indexes: [],
      endpoints: {},
      account_name: 'a@b.com',
    });
    expect(result.userId).toBe('auth-sub');
    expect(result.accountName).toBe('a@b.com');
  });

  describe('parent trace context', () => {
    const parentTraceContext = {
      _name: 'Onboarding - Social Login Attempt',
    } as unknown as TraceContext;

    it('exposes the parent trace context to the identifier auth provider during login', async () => {
      let contextDuringLogin: TraceContext | undefined;
      getMockMfaRecoveryController().authenticateIdentifier.mockImplementation(
        async () => {
          contextDuringLogin = getIdentifierLoginParentTraceContext();
          return await Promise.resolve(sessionWithSeedless());
        },
      );

      await getSeedlessTokensViaIdentifierLogin({
        authConnection,
        parentTraceContext,
      });

      expect(contextDuringLogin).toBe(parentTraceContext);
      expect(getIdentifierLoginParentTraceContext()).toBeUndefined();
    });

    it('clears the parent trace context when the login fails', async () => {
      getMockMfaRecoveryController().authenticateIdentifier.mockRejectedValue(
        new Error('provider failed'),
      );

      await expect(
        getSeedlessTokensViaIdentifierLogin({
          authConnection,
          parentTraceContext,
        }),
      ).rejects.toThrow('provider failed');

      expect(getIdentifierLoginParentTraceContext()).toBeUndefined();
    });
  });

  it('returns the key-bound recovery session without seedlessAuthData', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless(),
    );

    const { recoverySession } = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
    });

    expect(recoverySession).toEqual(keyBoundSessionFields);
    expect(recoverySession).not.toHaveProperty('seedlessAuthData');
  });

  it('fails when seedlessAuthData is missing', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue({
      ...keyBoundSessionFields,
    });

    const error = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
    }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      message:
        'MFA recovery: authenticateIdentifier did not return seedlessAuthData',
    });
    expect(getIdentifierLoginErrorCategory(error)).toBe(
      'identifier_validation',
    );
  });

  it('fails when seedless userId does not match the expected account', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        ...seedlessAuthData,
        userId: 'other-auth-sub',
      }),
    );

    const error = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
      expectedSeedlessUserId: 'auth-sub',
    }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      message: 'MFA recovery: signed in with a different account',
    });
    expect(getIdentifierLoginErrorCategory(error)).toBe(
      'identifier_validation',
    );
  });

  it.each([
    ['invalid_identifier_token', 'identifier_validation'],
    ['invalid_seedless_auth_data', 'identifier_validation'],
    ['incomplete_mutation', 'provider_login'],
  ])(
    'classifies the controller error %s as %s',
    async (code, expectedCategory) => {
      const controllerError = new MfaRecoveryError('controller error', code);
      getMockMfaRecoveryController().authenticateIdentifier.mockRejectedValue(
        controllerError,
      );

      const error = await getSeedlessTokensViaIdentifierLogin({
        authConnection,
      }).catch((caught: unknown) => caught);

      expect(error).toBe(controllerError);
      expect(getIdentifierLoginErrorCategory(error)).toBe(expectedCategory);
    },
  );

  it('skips the userId mismatch check when expectedSeedlessUserId is omitted', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless(),
    );

    await expect(
      getSeedlessTokensViaIdentifierLogin({ authConnection }),
    ).resolves.toMatchObject({ userId: 'auth-sub' });
  });

  it('throws when seedlessAuthData is missing idTokens', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        ...seedlessAuthData,
        idTokens: [],
      }),
    );

    const error = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
    }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      message: 'MFA recovery: seedlessAuthData is missing idTokens',
    });
    expect(getIdentifierLoginErrorCategory(error)).toBe(
      'identifier_validation',
    );
  });

  it('throws when seedlessAuthData is missing revokeToken', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        idTokens: ['auth-jwt'],
        accessToken: 'access',
        metadataAccessToken: 'metadata',
        refreshToken: 'refresh',
        authConnection: AuthConnection.Apple,
        authConnectionId: 'ios-apple',
        userId: 'auth-sub',
      }),
    );

    await expect(
      getSeedlessTokensViaIdentifierLogin({ authConnection }),
    ).rejects.toThrow('MFA recovery: seedlessAuthData is missing revokeToken');
  });

  it('omits account_name when socialLoginEmail is absent', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        idTokens: ['auth-jwt'],
        accessToken: 'access',
        metadataAccessToken: 'metadata',
        refreshToken: 'refresh',
        revokeToken: 'revoke',
        authConnection: AuthConnection.Apple,
        authConnectionId: 'ios-apple',
        userId: 'auth-sub',
      }),
    );

    const result = await getSeedlessTokensViaIdentifierLogin({
      authConnection,
    });

    expect(result.authResponse).not.toHaveProperty('account_name');
    expect(result.accountName).toBeUndefined();
  });
});
