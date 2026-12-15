import { AuthRequest } from 'expo-auth-session';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { AuthConnection } from '../../OAuthInterface';
import { OAuthErrorType } from '../../error';
import { AndroidAppleLoginHandler } from './apple';

jest.mock('expo-auth-session', () => ({
  AuthRequest: jest.fn(),
  ResponseType: {
    Code: 'code',
  },
}));

jest.mock('react-native-quick-crypto', () => ({
  randomBytes: jest
    .fn()
    .mockReturnValue(Buffer.alloc(32).fill(7) as unknown as Uint8Array),
  createHash: jest.fn().mockReturnValue({
    update: jest.fn().mockReturnValue({
      digest: jest.fn().mockReturnValue(new Uint8Array(32).fill(2)),
    }),
  }),
  randomUUID: jest.fn().mockReturnValue('fixed-apple-nonce'),
}));

const mockPromptAsync = jest.fn();

describe('AndroidAppleLoginHandler', () => {
  let handler: AndroidAppleLoginHandler;

  beforeEach(() => {
    jest.clearAllMocks();

    (AuthRequest as jest.Mock).mockImplementation(() => ({
      promptAsync: mockPromptAsync,
      codeVerifier: 'test-code-verifier',
    }));
    mockPromptAsync.mockResolvedValue({
      type: 'success',
      params: {
        code: 'test-auth-code',
        state: JSON.stringify({ nonce: 'fixed-apple-nonce' }),
      },
    });

    handler = new AndroidAppleLoginHandler({
      clientId: 'test-client-id',
      appRedirectUri: 'test://redirect',
      authServerUrl: 'https://test-auth-server.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
    });
  });

  describe('login', () => {
    it('sends the provided nonce as an extra auth param', async () => {
      await handler.login('caller-nonce');

      expect(AuthRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          extraParams: expect.objectContaining({ nonce: 'caller-nonce' }),
        }),
      );
    });

    it('omits the nonce extra param when none is provided', async () => {
      await handler.login();

      const [requestOptions] = (AuthRequest as jest.Mock).mock.calls[0];
      expect(requestOptions.extraParams).not.toHaveProperty('nonce');
    });

    it('returns the authorization code from result params when present', async () => {
      const result = await handler.login();

      expect(result).toEqual(
        expect.objectContaining({
          authConnection: AuthConnection.Apple,
          code: 'test-auth-code',
          clientId: 'test-client-id',
          redirectUri: 'https://test-auth-server.com/api/v1/oauth/callback',
          codeVerifier: expect.any(String),
        }),
      );
    });

    it('falls back to the PKCE challenge when result params omit code', async () => {
      mockPromptAsync.mockResolvedValueOnce({
        type: 'success',
        params: {
          state: JSON.stringify({ nonce: 'fixed-apple-nonce' }),
        },
      });

      const result = await handler.login();
      const [requestOptions] = (AuthRequest as jest.Mock).mock.calls[0];
      const { code_challenge: expectedChallenge } = JSON.parse(
        requestOptions.state,
      );

      expect(result.code).toBe(expectedChallenge);
      expect(expectedChallenge).toEqual(expect.any(String));
    });

    it('falls back to the PKCE challenge when result params code is empty or whitespace', async () => {
      mockPromptAsync.mockResolvedValueOnce({
        type: 'success',
        params: {
          code: '   ',
          state: JSON.stringify({ nonce: 'fixed-apple-nonce' }),
        },
      });

      const result = await handler.login();
      const [requestOptions] = (AuthRequest as jest.Mock).mock.calls[0];
      const { code_challenge: expectedChallenge } = JSON.parse(
        requestOptions.state,
      );

      expect(result.code).toBe(expectedChallenge);
      expect(expectedChallenge).toEqual(expect.any(String));
    });

    it('throws InvalidOauthStateError when state is missing from result params', async () => {
      mockPromptAsync.mockResolvedValueOnce({
        type: 'success',
        params: { code: 'test-auth-code' },
      });

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.InvalidOauthStateError,
      });
    });

    it('throws InvalidOauthStateError when state nonce does not match', async () => {
      mockPromptAsync.mockResolvedValueOnce({
        type: 'success',
        params: {
          code: 'test-auth-code',
          state: JSON.stringify({ nonce: 'wrong-nonce' }),
        },
      });

      await expect(handler.login()).rejects.toMatchObject({
        code: OAuthErrorType.InvalidOauthStateError,
      });
    });
  });
});
