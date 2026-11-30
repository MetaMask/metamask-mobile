import {
  AppleAuthenticationScope,
  signInAsync,
} from 'expo-apple-authentication';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { OAuthErrorType } from '../../error';
import { IosAppleLoginHandler } from './apple';

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));

const mockSignInAsync = jest.mocked(signInAsync);

describe('IosAppleLoginHandler', () => {
  let handler: IosAppleLoginHandler;

  beforeEach(() => {
    jest.clearAllMocks();
    handler = new IosAppleLoginHandler({
      clientId: 'com.metamask.ios',
      authServerUrl: 'https://auth.example.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
      nonce: 'recovery-nonce',
    });
  });

  describe('login', () => {
    it('returns the Apple identity token and sends a caller nonce', async () => {
      mockSignInAsync.mockResolvedValue({
        identityToken: 'apple-id-token',
      } as never);

      const result = await handler.login();

      expect(mockSignInAsync).toHaveBeenCalledWith({
        requestedScopes: [
          AppleAuthenticationScope.FULL_NAME,
          AppleAuthenticationScope.EMAIL,
        ],
        nonce: 'recovery-nonce',
      });
      expect(result).toEqual({
        authConnection: 'apple',
        idToken: 'apple-id-token',
        clientId: 'com.metamask.ios',
      });
    });

    it('omits nonce when the caller did not supply one', async () => {
      const plainHandler = new IosAppleLoginHandler({
        clientId: 'com.metamask.ios',
        authServerUrl: 'https://auth.example.com',
        web3AuthNetwork: Web3AuthNetwork.Mainnet,
      });
      mockSignInAsync.mockResolvedValue({
        identityToken: 'apple-id-token',
      } as never);

      await plainHandler.login();

      expect(mockSignInAsync).toHaveBeenCalledWith({
        requestedScopes: [
          AppleAuthenticationScope.FULL_NAME,
          AppleAuthenticationScope.EMAIL,
        ],
      });
    });

    it('throws AppleLoginError when identityToken is missing', async () => {
      mockSignInAsync.mockResolvedValue({ identityToken: null } as never);

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.AppleLoginError,
      });
    });

    it('normalizes ERR_REQUEST_CANCELED to UserCancelled', async () => {
      const cancelError = Object.assign(new Error('The user canceled'), {
        code: 'ERR_REQUEST_CANCELED',
      });
      mockSignInAsync.mockRejectedValue(cancelError);

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.UserCancelled,
      });
    });

    it('wraps unexpected Apple sign-in errors in AppleLoginError', async () => {
      mockSignInAsync.mockRejectedValue(new Error('Keychain failure'));

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.AppleLoginError,
      });
    });
  });
});
