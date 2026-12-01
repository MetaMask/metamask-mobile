import { AuthConnection } from '../../OAuthInterface';
import { OAuthError, OAuthErrorType } from '../../error';
import { AndroidGoogleLoginHandler } from './google';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { signInWithGoogle } from '@metamask/react-native-acm';
import Logger from '../../../../util/Logger';

jest.mock('@metamask/react-native-acm', () => ({
  signInWithGoogle: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const mockSignInWithGoogle = signInWithGoogle as jest.Mock;

describe('AndroidGoogleLoginHandler', () => {
  let handler: AndroidGoogleLoginHandler;

  beforeEach(() => {
    jest.clearAllMocks();

    handler = new AndroidGoogleLoginHandler({
      clientId: 'test-client-id',
      authServerUrl: 'https://test-auth-server.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
    });
  });

  describe('login', () => {
    it('sends the caller nonce to Google ACM', async () => {
      const boundHandler = new AndroidGoogleLoginHandler({
        clientId: 'test-client-id',
        authServerUrl: 'https://test-auth-server.com',
        web3AuthNetwork: Web3AuthNetwork.Mainnet,
        nonce: '0xbound-nonce',
      });
      mockSignInWithGoogle.mockResolvedValue({
        type: 'google-signin',
        idToken: 'google-id-token',
      });

      await boundHandler.login();

      expect(mockSignInWithGoogle).toHaveBeenCalledWith(
        expect.objectContaining({
          nonce: '0xbound-nonce',
          disableLegacyFallback: true,
        }),
      );
    });

    it('keeps the legacy sign-in fallback when the nonce is generated', async () => {
      mockSignInWithGoogle.mockResolvedValue({
        type: 'google-signin',
        idToken: 'google-id-token',
      });

      await handler.login();

      expect(mockSignInWithGoogle).toHaveBeenCalledWith(
        expect.objectContaining({ disableLegacyFallback: false }),
      );
    });

    it('throws GoogleLoginOneTapFailure, not UserCancelled, when legacy fallback is disabled', async () => {
      const nativeError = Object.assign(
        new Error(
          'Credential Manager failed and legacy sign-in is disabled: No credentials available',
        ),
        { code: 'E_LEGACY_FALLBACK_DISABLED' },
      );
      mockSignInWithGoogle.mockRejectedValue(nativeError);

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.GoogleLoginOneTapFailure,
      });
      expect(Logger.error).toHaveBeenCalledWith(
        nativeError,
        expect.objectContaining({
          tags: expect.objectContaining({ acm_error: 'no_credential' }),
        }),
      );
    });

    it('throws UserCancelled when user explicitly cancels', async () => {
      mockSignInWithGoogle.mockRejectedValue(new Error('User cancelled'));

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });

      expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('throws UserCancelled when ACM returns no credential', async () => {
      const nativeError = new Error('Legacy sign-in returned no credential');
      mockSignInWithGoogle.mockRejectedValue(nativeError);

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });

      expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        nativeError,
        expect.objectContaining({
          tags: expect.objectContaining({
            acm_error: 'no_credential',
            view: 'AndroidGoogleLogin',
          }),
        }),
      );
    });

    it('treats American spelling "canceled" as UserCancelled', async () => {
      mockSignInWithGoogle.mockRejectedValue(
        new Error('One Tap was canceled by the user'),
      );

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });
    });

    it('treats One Tap failure with cancel wording as UserCancelled', async () => {
      mockSignInWithGoogle.mockRejectedValue(
        new Error(
          'During begin signin, failure response from one tap: canceled',
        ),
      );

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });

      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('throws GoogleLoginOneTapFailure for One Tap failure without cancel wording', async () => {
      const nativeError = new Error(
        'During begin signin, failure response from one tap',
      );
      mockSignInWithGoogle.mockRejectedValue(nativeError);

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.GoogleLoginOneTapFailure,
      });

      expect(Logger.error).toHaveBeenCalledWith(
        nativeError,
        expect.objectContaining({
          tags: expect.objectContaining({
            acm_error: 'one_tap_failure',
          }),
        }),
      );
    });

    it('throws GoogleLoginNoMatchingCredential when One Tap failure includes matching credential', async () => {
      mockSignInWithGoogle.mockRejectedValue(
        new Error(
          'During begin signin, failure response from one tap. 16: [28433] Cannot find matching credential error',
        ),
      );

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.GoogleLoginNoMatchingCredential,
      });
    });

    it('treats resolved cancel result as UserCancelled', async () => {
      mockSignInWithGoogle.mockResolvedValue({ type: 'cancel' });

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });
    });

    it('throws GoogleLoginUserDisabledOneTapFeature when user disabled One Tap', async () => {
      mockSignInWithGoogle.mockRejectedValue(
        new Error('user disabled the feature'),
      );

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.GoogleLoginUserDisabledOneTapFeature,
      });

      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('throws GoogleLoginNoProviderDependencies when provider dependencies not found', async () => {
      mockSignInWithGoogle.mockRejectedValue(
        new Error(
          'e1 error N0.j: getCredentialAsync no provider dependencies found - please ensure the desired provider dependencies are added',
        ),
      );

      await expect(handler.login()).rejects.toThrow(OAuthError);
      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.GoogleLoginNoProviderDependencies,
      });
    });
  });

  describe('getAuthTokenRequestData', () => {
    it('returns correct auth request params when idToken is provided', () => {
      const params = {
        authConnection: AuthConnection.Google,
        idToken: 'test-id-token',
        clientId: 'test-client-id',
        web3AuthNetwork: Web3AuthNetwork.Mainnet,
      };

      const result = handler.getAuthTokenRequestData(params);

      expect(result).toEqual({
        client_id: 'test-client-id',
        id_token: 'test-id-token',
        login_provider: AuthConnection.Google,
        network: Web3AuthNetwork.Mainnet,
      });
    });

    it('throws InvalidGetAuthTokenParams error when idToken is missing', () => {
      const params = {
        authConnection: AuthConnection.Google,
        code: 'test-code',
        clientId: 'test-client-id',
        web3AuthNetwork: Web3AuthNetwork.Mainnet,
      };

      expect(() =>
        handler.getAuthTokenRequestData(
          params as unknown as Parameters<
            typeof handler.getAuthTokenRequestData
          >[0],
        ),
      ).toThrow(OAuthError);
      expect(() =>
        handler.getAuthTokenRequestData(
          params as unknown as Parameters<
            typeof handler.getAuthTokenRequestData
          >[0],
        ),
      ).toThrow('handleAndroidGoogleLogin: Invalid params');
    });
  });

  describe('properties', () => {
    it('has correct authConnection', () => {
      expect(handler.authConnection).toBe(AuthConnection.Google);
    });
  });
});
