import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import type { Identifier } from '@metamask/mfa-recovery-controller';
import {
  AuthConnection,
  type AuthRequestParams,
  type AuthResponse,
  type HandleFlowParams,
  type LoginHandlerResult,
  type OAuthLoginUserInfo,
} from '../../OAuthInterface';
import { OAuthError, OAuthErrorType } from '../../error';
import { authenticateViaMfaIdentifier } from '../../../MfaRecovery/mfaIdentifierLogin';
import { BaseLoginHandler } from '../baseHandler';
import { MfaLoginHandler } from './MfaLoginHandler';

jest.mock('react-native-quick-crypto', () => ({
  randomUUID: jest.fn().mockReturnValue('mock-nonce'),
}));

jest.mock('../../../MfaRecovery/mfaIdentifierLogin', () => ({
  authenticateViaMfaIdentifier: jest.fn(),
}));

const mockAuthenticateViaMfaIdentifier = jest.mocked(
  authenticateViaMfaIdentifier,
);

const providerLogin = jest.fn();
const providerGetAuthTokens = jest.fn();
const providerGetUserInfo = jest.fn();

class ProviderHandler extends BaseLoginHandler {
  get authConnection(): AuthConnection {
    return AuthConnection.Google;
  }

  get scope(): string[] {
    return ['openid', 'email'];
  }

  get authServerPath(): string {
    return 'auth/google';
  }

  async login(): Promise<LoginHandlerResult | undefined> {
    return providerLogin();
  }

  async getAuthTokens(): Promise<AuthResponse> {
    return providerGetAuthTokens();
  }

  getUserInfo(): OAuthLoginUserInfo {
    return providerGetUserInfo();
  }

  getAuthTokenRequestData(params: HandleFlowParams): AuthRequestParams {
    return {
      id_token: 'idToken' in params ? params.idToken : '',
      client_id: params.clientId,
      login_provider: params.authConnection,
      network: params.web3AuthNetwork,
    };
  }
}

const identifier: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: '',
  verifier: null,
};

const mfaLogin = { identifier, expectedSeedlessUserId: 'seedless-user-id' };

const authResponse: AuthResponse = {
  id_token: 'auth-server-id-token',
  access_token: 'access-token',
  metadata_access_token: 'metadata-access-token',
  refresh_token: 'refresh-token',
  revoke_token: 'revoke-token',
  indexes: [],
  endpoints: {},
  account_name: 'user@example.com',
};

const createProviderHandler = (): ProviderHandler =>
  new ProviderHandler({
    authServerUrl: 'https://auth.example.com',
    clientId: 'google-client-id',
    web3AuthNetwork: Web3AuthNetwork.Mainnet,
  });

describe('MfaLoginHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthenticateViaMfaIdentifier.mockResolvedValue({
      authResponse,
      userId: 'seedless-user-id',
      accountName: 'user@example.com',
    });
  });

  it('exposes the identity of the provider handler it wraps', () => {
    const provider = createProviderHandler();

    const handler = new MfaLoginHandler(provider, mfaLogin);

    expect(handler).toBeInstanceOf(BaseLoginHandler);
    expect(handler.authConnection).toBe(AuthConnection.Google);
    expect(handler.scope).toStrictEqual(['openid', 'email']);
    expect(handler.authServerPath).toBe('auth/google');
    expect(handler.options).toBe(provider.options);
  });

  it('delegates getAuthTokenRequestData to the provider handler', () => {
    const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);
    const params: HandleFlowParams = {
      authConnection: AuthConnection.Google,
      idToken: 'provider-id-token',
      clientId: 'google-client-id',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
    };

    expect(handler.getAuthTokenRequestData(params)).toStrictEqual({
      id_token: 'provider-id-token',
      client_id: 'google-client-id',
      login_provider: AuthConnection.Google,
      network: Web3AuthNetwork.Mainnet,
    });
  });

  describe('login', () => {
    it('runs one authenticateIdentifier login instead of the provider login', async () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);

      const result = await handler.login();

      expect(mockAuthenticateViaMfaIdentifier).toHaveBeenCalledTimes(1);
      expect(mockAuthenticateViaMfaIdentifier).toHaveBeenCalledWith(mfaLogin);
      expect(providerLogin).not.toHaveBeenCalled();
      expect(result).toStrictEqual({
        authConnection: AuthConnection.Google,
        idToken: 'auth-server-id-token',
        clientId: 'google-client-id',
      });
    });

    it('rethrows errors from the MFA login unchanged', async () => {
      const cancelled = new OAuthError(
        'user cancelled',
        OAuthErrorType.UserCancelled,
      );
      mockAuthenticateViaMfaIdentifier.mockRejectedValue(cancelled);
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);

      await expect(handler.login()).rejects.toBe(cancelled);
    });
  });

  describe('after login', () => {
    it('returns the auth-server tokens without a network request', async () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);
      await handler.login();

      await expect(handler.getAuthTokens()).resolves.toBe(authResponse);
      expect(providerGetAuthTokens).not.toHaveBeenCalled();
    });

    it('returns the seedless user id and account name', async () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);
      await handler.login();

      expect(handler.getUserInfo()).toStrictEqual({
        userId: 'seedless-user-id',
        accountName: 'user@example.com',
      });
      expect(providerGetUserInfo).not.toHaveBeenCalled();
    });

    it('returns an empty account name when the account has no email', async () => {
      mockAuthenticateViaMfaIdentifier.mockResolvedValue({
        authResponse,
        userId: 'seedless-user-id',
        accountName: undefined,
      });
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);
      await handler.login();

      expect(handler.getUserInfo()).toStrictEqual({
        userId: 'seedless-user-id',
        accountName: '',
      });
    });
  });

  describe('before login completes', () => {
    it('rejects getAuthTokens', async () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);

      await expect(handler.getAuthTokens()).rejects.toThrow(
        'MFA login handler: login() has not completed',
      );
    });

    it('throws from getUserInfo', () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);

      expect(() => handler.getUserInfo()).toThrow(
        'MFA login handler: login() has not completed',
      );
    });

    it('has no result when the login fails', async () => {
      const handler = new MfaLoginHandler(createProviderHandler(), mfaLogin);
      mockAuthenticateViaMfaIdentifier.mockRejectedValue(new Error('failed'));

      await expect(handler.login()).rejects.toThrow('failed');
      await expect(handler.getAuthTokens()).rejects.toThrow(
        'MFA login handler: login() has not completed',
      );
    });
  });
});
