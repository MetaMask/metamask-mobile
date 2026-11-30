import { AuthConnection } from '../OAuthService/OAuthInterface';
import Engine from '../Engine';
import {
  authenticateViaMfaIdentifier,
  buildMfaIdentifierLogin,
  buildOidcIdentifier,
} from './mfaIdentifierLogin';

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

describe('buildOidcIdentifier', () => {
  it('maps auth connection to OIDC issuer namespace', () => {
    expect(
      buildOidcIdentifier({
        authConnection: AuthConnection.Google,
        providerSubject: 'google-sub-1',
      }),
    ).toEqual({
      type: 'social',
      namespace: 'https://accounts.google.com',
      value: 'google-sub-1',
      verifier: null,
    });
  });

  it('allows empty provider subject for rehydration discovery', () => {
    expect(
      buildOidcIdentifier({
        authConnection: AuthConnection.Google,
      }),
    ).toEqual({
      type: 'social',
      namespace: 'https://accounts.google.com',
      value: '',
      verifier: null,
    });
  });

  it('preserves an explicit verifier', () => {
    expect(
      buildOidcIdentifier({
        authConnection: AuthConnection.Telegram,
        providerSubject: 'tg-1',
        verifier: { auds: ['bot'] },
      }),
    ).toEqual({
      type: 'social',
      namespace: 'https://oauth.telegram.org',
      value: 'tg-1',
      verifier: { auds: ['bot'] },
    });
  });
});

describe('buildMfaIdentifierLogin', () => {
  const enabledParams = {
    isMfaEnabled: true,
    hasMfaRecoveryController: true,
    createWallet: false,
    provider: AuthConnection.Google,
    seedlessUserId: 'seedless-user-1',
    seedlessAuthConnection: AuthConnection.Google,
  };

  const googleIdentifier = {
    type: 'social',
    namespace: 'https://accounts.google.com',
    value: '',
    verifier: null,
  };

  it('checks the account when rehydrating a matching provider', () => {
    expect(buildMfaIdentifierLogin(enabledParams)).toEqual({
      identifier: googleIdentifier,
      expectedSeedlessUserId: 'seedless-user-1',
    });
  });

  it.each([
    ['this is wallet creation', { createWallet: true }],
    ['there is no seedless user', { seedlessUserId: null }],
    [
      'the seedless state is for another provider',
      { seedlessAuthConnection: AuthConnection.Apple },
    ],
  ])(
    'uses authenticateIdentifier without an account check when %s',
    (_label, override) => {
      expect(
        buildMfaIdentifierLogin({ ...enabledParams, ...override }),
      ).toEqual({
        identifier: googleIdentifier,
        expectedSeedlessUserId: undefined,
      });
    },
  );

  it.each([
    ['the MFA flag is off', { isMfaEnabled: false }],
    ['the MFA controller is missing', { hasMfaRecoveryController: false }],
  ])('returns undefined when %s', (_label, override) => {
    expect(
      buildMfaIdentifierLogin({ ...enabledParams, ...override }),
    ).toBeUndefined();
  });
});

describe('authenticateViaMfaIdentifier', () => {
  const identifier = buildOidcIdentifier({
    authConnection: AuthConnection.Apple,
    providerSubject: 'apple-sub-1',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls authenticateIdentifier once and maps the seedless tokens to an auth response', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless(),
    );

    const result = await authenticateViaMfaIdentifier({
      identifier,
      expectedSeedlessUserId: 'auth-sub',
    });

    expect(
      getMockMfaRecoveryController().authenticateIdentifier,
    ).toHaveBeenCalledTimes(1);
    expect(
      getMockMfaRecoveryController().authenticateIdentifier,
    ).toHaveBeenCalledWith(identifier);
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

  it('fails when seedlessAuthData is missing', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue({
      ...keyBoundSessionFields,
    });

    await expect(authenticateViaMfaIdentifier({ identifier })).rejects.toThrow(
      'MFA recovery: authenticateIdentifier did not return seedlessAuthData',
    );
  });

  it('fails when seedless userId does not match the expected account', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        ...seedlessAuthData,
        userId: 'other-auth-sub',
      }),
    );

    await expect(
      authenticateViaMfaIdentifier({
        identifier,
        expectedSeedlessUserId: 'auth-sub',
      }),
    ).rejects.toThrow('MFA recovery: signed in with a different account');
  });

  it('skips the userId mismatch check when expectedSeedlessUserId is omitted', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless(),
    );

    await expect(
      authenticateViaMfaIdentifier({ identifier }),
    ).resolves.toMatchObject({ userId: 'auth-sub' });
  });

  it('throws when MfaRecoveryController is missing from Engine', async () => {
    const previous = (
      Engine.context as unknown as {
        MfaRecoveryController?: unknown;
      }
    ).MfaRecoveryController;
    (
      Engine.context as unknown as {
        MfaRecoveryController?: unknown;
      }
    ).MfaRecoveryController = undefined;

    await expect(authenticateViaMfaIdentifier({ identifier })).rejects.toThrow(
      'MfaRecoveryController is not on Engine.context',
    );

    (
      Engine.context as unknown as {
        MfaRecoveryController?: unknown;
      }
    ).MfaRecoveryController = previous;
  });

  it('throws when seedlessAuthData is missing idTokens', async () => {
    getMockMfaRecoveryController().authenticateIdentifier.mockResolvedValue(
      sessionWithSeedless({
        ...seedlessAuthData,
        idTokens: [],
      }),
    );

    await expect(authenticateViaMfaIdentifier({ identifier })).rejects.toThrow(
      'MFA recovery: seedlessAuthData is missing idTokens',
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

    await expect(authenticateViaMfaIdentifier({ identifier })).rejects.toThrow(
      'MFA recovery: seedlessAuthData is missing revokeToken',
    );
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

    const result = await authenticateViaMfaIdentifier({ identifier });

    expect(result.authResponse).not.toHaveProperty('account_name');
    expect(result.accountName).toBeUndefined();
  });
});
