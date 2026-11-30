import { AuthRequest } from 'expo-auth-session';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { AndroidAppleLoginHandler } from './apple';

jest.mock('expo-auth-session', () => ({
  AuthRequest: jest.fn(),
  ResponseType: { Code: 'code' },
}));

jest.mock('react-native-quick-crypto', () => ({
  randomBytes: jest.fn().mockReturnValue(Buffer.alloc(32).fill(3)),
  createHash: jest.fn().mockReturnValue({
    update: jest.fn().mockReturnValue({
      digest: jest.fn().mockReturnValue(new Uint8Array(32).fill(4)),
    }),
  }),
  randomUUID: jest.fn().mockReturnValue('generated-nonce'),
}));

jest.mock('react-native-quick-base64', () => ({
  fromByteArray: (uint8: Uint8Array) => Buffer.from(uint8).toString('base64'),
  toByteArray: (b64: string) => new Uint8Array(Buffer.from(b64, 'base64')),
}));

const mockPromptAsync = jest.fn();

describe('AndroidAppleLoginHandler nonce', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AuthRequest as jest.Mock).mockImplementation(() => ({
      promptAsync: mockPromptAsync,
    }));
    mockPromptAsync.mockResolvedValue({ type: 'cancel' });
  });

  it('sends a caller nonce on the Apple authorize request', async () => {
    const handler = new AndroidAppleLoginHandler({
      clientId: 'apple-service-id',
      appRedirectUri: 'app://redirect',
      authServerUrl: 'https://auth.example.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
      nonce: 'bound-nonce',
    });

    await expect(handler.login()).rejects.toThrow('cancelled');

    expect(AuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        extraParams: {
          response_mode: 'form_post',
          nonce: 'bound-nonce',
        },
      }),
    );
  });

  it('omits nonce when the caller did not supply one', async () => {
    const handler = new AndroidAppleLoginHandler({
      clientId: 'apple-service-id',
      appRedirectUri: 'app://redirect',
      authServerUrl: 'https://auth.example.com',
      web3AuthNetwork: Web3AuthNetwork.Mainnet,
    });

    await expect(handler.login()).rejects.toThrow('cancelled');

    expect(AuthRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        extraParams: { response_mode: 'form_post' },
      }),
    );
  });
});
