import { AuthConnection } from '../../OAuthInterface';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { signInAsync } from 'expo-apple-authentication';
import { IosAppleLoginHandler } from './apple';

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: {
    FULL_NAME: 0,
    EMAIL: 1,
  },
}));

jest.mock('../../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const mockSignInAsync = signInAsync as jest.Mock;

describe('IosAppleLoginHandler', () => {
  let handler: IosAppleLoginHandler;

  beforeEach(() => {
    jest.clearAllMocks();

    handler = new IosAppleLoginHandler({
      clientId: 'test-client-id',
      authServerUrl: 'https://test-auth-server.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
    });
  });

  describe('login', () => {
    it('passes the provided nonce to Sign in with Apple', async () => {
      mockSignInAsync.mockResolvedValue({ identityToken: 'apple-id-token' });

      await handler.login('caller-nonce');

      expect(mockSignInAsync).toHaveBeenCalledWith(
        expect.objectContaining({ nonce: 'caller-nonce' }),
      );
    });

    it('omits the nonce when none is provided', async () => {
      mockSignInAsync.mockResolvedValue({ identityToken: 'apple-id-token' });

      await handler.login();

      expect(mockSignInAsync.mock.calls[0][0]).not.toHaveProperty('nonce');
    });

    it('returns the identity token as the ID token result', async () => {
      mockSignInAsync.mockResolvedValue({ identityToken: 'apple-id-token' });

      await expect(handler.login('caller-nonce')).resolves.toEqual({
        authConnection: AuthConnection.Apple,
        idToken: 'apple-id-token',
        clientId: 'test-client-id',
      });
    });
  });
});
