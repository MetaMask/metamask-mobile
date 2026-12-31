import { ethers } from 'ethers';
import Logger from '../../../../../util/Logger';
import type {
  ImmersveFundingChannel,
  ImmersveProgramConfig,
} from '../../../../../selectors/featureFlagController/card';
import { CardApiError } from '../services/BaanxService';
import type { ImmersveService } from '../services/ImmersveService';
import type { ImmersveProviderConfig } from '../services/immersve-config';
import {
  CardProviderError,
  CardProviderErrorCode,
  CardStatus,
  CardType,
  FundingAssetStatus,
  type CardAuthSession,
  type CardAuthTokens,
} from '../provider-types';
import {
  ARBITRUM_SEPOLIA_RPC_URL,
  ARBITRUM_SEPOLIA_USDC_TOKEN_ADDRESS,
  BASE_SEPOLIA_USDC_TOKEN_ADDRESS,
} from '../../../../../components/UI/Card/constants';
import { readErc20AllowanceAndBalance } from '../../../../../components/UI/Card/util/onChainAllowance';
import { ImmersveProvider } from './ImmersveProvider';

jest.mock('../../../../../util/Logger');
jest.mock('../../../../../components/UI/Card/util/onChainAllowance', () => ({
  readErc20AllowanceAndBalance: jest.fn(),
}));

const mockReadErc20AllowanceAndBalance =
  readErc20AllowanceAndBalance as jest.MockedFunction<
    typeof readErc20AllowanceAndBalance
  >;

const CONFIG: ImmersveProviderConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://api.test.immersve.com',
  secureBaseUrl: 'https://test-sec.immersve.com',
  clientApplicationId: 'client-app-1',
  appUrl: 'https://app.immersve.com',
};

const PROGRAM_CONFIG: ImmersveProgramConfig = {
  network: 'base-sepolia',
  cardProgramId: 'program-1',
  partnerAccountId: 'partner-1',
  fundingChannelId: 'base-channel',
};

const PROGRAM_CONFIG_WITH_SPENDER: ImmersveProgramConfig = {
  ...PROGRAM_CONFIG,
  spenderAddress: '0x2222222222222222222222222222222222222222',
};

function makeJwt(expMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(expMs / 1000) }),
  ).toString('base64');
  return `h.${payload}.s`;
}

const MONEY_ACCOUNT_CHANNEL: ImmersveFundingChannel = {
  source: 'moneyAccount',
  fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
  assetId: 'eip155:143/erc20:0x1C8a336051D2024E318A229d01F9F6CF96efD316',
  spenderAddress: '0xBcD8FAeD3A67d72Ac7697D227582A6198B968964',
  caipChainId: 'eip155:143',
  network: 'monad-mainnet',
  tokenAddress: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
  decimals: 6,
  symbol: 'vmUSD',
};

const LINEA_USDC_CHANNEL: ImmersveFundingChannel = {
  source: 'wallet',
  fundingChannelId: 'usdc-linea-channel',
  assetId: 'eip155:59144/erc20:0x176211869cA2b568f2A7D4EE941E073a821EE1ff',
  spenderAddress: '0x3333333333333333333333333333333333333333',
  caipChainId: 'eip155:59144',
  network: 'linea-mainnet',
  tokenAddress: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff',
  decimals: 6,
  symbol: 'USDC',
  rpcUrl: 'https://linea.example',
  fallbackRpcUrl: 'https://rpc.linea.build',
};

function createProvider(
  programConfig: ImmersveProgramConfig | null = PROGRAM_CONFIG,
  extras?: {
    getFundingChannel?: () => ImmersveFundingChannel | null;
    findFundingChannelById?: (
      channelId: string,
    ) => ImmersveFundingChannel | null;
    getSelectedCountry?: () => string | null;
    isMfaEnabled?: () => boolean;
    getMoneyAccountVaultChannels?: () => {
      standard: ImmersveFundingChannel | null;
      premium: ImmersveFundingChannel | null;
    };
  },
) {
  const service = {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    request: jest.fn(),
  } as unknown as ImmersveService & {
    get: jest.Mock;
    post: jest.Mock;
    patch: jest.Mock;
    request: jest.Mock;
  };
  const provider = new ImmersveProvider({
    service,
    config: CONFIG,
    getProgramConfig: () => programConfig,
    getFundingChannel: extras?.getFundingChannel,
    findFundingChannelById: extras?.findFundingChannelById,
    getSelectedCountry: extras?.getSelectedCountry,
    isMfaEnabled: extras?.isMfaEnabled,
    getMoneyAccountVaultChannels: extras?.getMoneyAccountVaultChannels,
  });
  return { provider, service };
}

const FIXED_NOW = new Date('2024-06-01T12:00:00.000Z').getTime();

const TOKENS: CardAuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  accessTokenExpiresAt: FIXED_NOW + 60 * 60 * 1000,
  refreshTokenExpiresAt: FIXED_NOW + 30 * 24 * 60 * 60 * 1000,
  location: 'international',
  cardholderAccountId: 'cardholder-1',
  accountAddress: '0xabc',
};

const activeCard = {
  id: 'card-1',
  accountId: 'cardholder-1',
  type: 'virtual',
  createdAt: '2024-01-02T00:00:00.000Z',
  modifiedAt: '2024-01-02T00:00:00.000Z',
  expiresAt: '2029-01-01T00:00:00.000Z',
  isBlocked: false,
  status: 'active',
  fundingSourceIds: ['fs-1'],
  panLast4: '1234',
  seriesId: '91ad6fea3b52ca58d60d7fd310f789ec',
};

describe('ImmersveProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(FIXED_NOW);
    jest.spyOn(ethers.providers, 'StaticJsonRpcProvider').mockImplementation(
      () =>
        ({
          getBlockNumber: jest.fn().mockResolvedValue(1),
        }) as unknown as ethers.providers.StaticJsonRpcProvider,
    );
  });

  afterEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('capabilities', () => {
    it('uses SIWE and disables cashback/credit', () => {
      const { provider } = createProvider();
      expect(provider.id).toBe('immersve');
      expect(provider.capabilities.authMethod).toBe('siwe');
      expect(provider.capabilities.supportsCashback).toBe(false);
      expect(provider.capabilities.supportsCredit).toBe(false);
      expect(provider.capabilities.supportsTransactionHistory).toBe(true);
      expect(provider.capabilities.supportsMoneyAccountLinking).toBe(false);
      expect(provider.capabilities.onboarding.type).toBe('webview');
      expect(provider.capabilities.pushProvisioning).toEqual({
        applePay: true,
        googlePay: false,
      });
    });

    it('enables Money account linking only when the funding channel spends from it', () => {
      const { provider } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });

      expect(provider.capabilities.supportsMoneyAccountLinking).toBe(true);
      expect(provider.capabilities.fundingChains).toContain('eip155:143');
    });

    it('adds a wallet channel chain without enabling Money account linking', () => {
      const { provider } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => LINEA_USDC_CHANNEL,
        getSelectedCountry: () => 'TH',
      });

      expect(provider.capabilities.supportsMoneyAccountLinking).toBe(false);
      expect(provider.capabilities.fundingChains).toContain('eip155:59144');
    });
  });

  describe('initiateAuth', () => {
    it('throws when no address is provided', async () => {
      const { provider } = createProvider();
      await expect(provider.initiateAuth('GB')).rejects.toBeInstanceOf(
        CardProviderError,
      );
    });

    it('posts login-init with autoSignup and returns the SIWE step', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'Immersve wants you to sign in...' },
      });

      const session = await provider.initiateAuth('GB', { address: '0xabc' });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({
          loginMethod: 'siwe',
          network: 'base-sepolia',
          clientApplicationId: 'client-app-1',
          scopes: ['cardholder-partner'],
          address: '0xabc',
          url: 'https://app.immersve.com',
          autoSignup: true,
        }),
      );
      expect(session.id).toBe('login-req-1');
      expect(session.currentStep).toStrictEqual({
        type: 'siwe',
        message: 'Immersve wants you to sign in...',
      });
      expect(session._metadata).toMatchObject({
        address: '0xabc',
        country: 'GB',
        loginRequestId: 'login-req-1',
      });
    });

    it('falls back to base-sepolia when immersve feature flag is null', async () => {
      const { provider, service } = createProvider(null);
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'msg' },
      });

      await provider.initiateAuth('GB', { address: '0xabc' });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({ network: 'base-sepolia' }),
      );
    });

    it('prefers the feature-flag clientApplicationId over the env config', async () => {
      const { provider, service } = createProvider({
        ...PROGRAM_CONFIG,
        clientApplicationId: 'flag-app',
      });
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'sign in' },
      });

      await provider.initiateAuth('GB', { address: '0xabc' });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({ clientApplicationId: 'flag-app' }),
      );
    });

    it('prefers the feature-flag appUrl over the env config', async () => {
      const { provider, service } = createProvider({
        ...PROGRAM_CONFIG,
        appUrl: 'https://flag.app',
      });
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'sign in' },
      });

      await provider.initiateAuth('GB', { address: '0xabc' });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({ url: 'https://flag.app' }),
      );
    });

    it('honours autoSignup: false when provided', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'sign in' },
      });

      await provider.initiateAuth('GB', {
        address: '0xabc',
        autoSignup: false,
      });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({ autoSignup: false }),
      );
    });

    it.each([
      [401, CardProviderErrorCode.InvalidCredentials],
      [403, CardProviderErrorCode.Forbidden],
      [404, CardProviderErrorCode.NotFound],
      [409, CardProviderErrorCode.Conflict],
      [408, CardProviderErrorCode.Timeout],
      [500, CardProviderErrorCode.ServerError],
      [0, CardProviderErrorCode.Network],
    ] as const)(
      'maps API status %s to %s',
      async (statusCode, expectedCode) => {
        const { provider, service } = createProvider();
        service.post.mockRejectedValue(
          new CardApiError(statusCode, '/auth/login-init', 'fail'),
        );

        await expect(
          provider.initiateAuth('GB', { address: '0xabc' }),
        ).rejects.toMatchObject({ code: expectedCode, statusCode });
      },
    );

    it('reports non-auth initiateAuth failures to Sentry', async () => {
      const { provider, service } = createProvider();
      const apiError = new CardApiError(500, '/auth/login-init', 'fail');
      service.post.mockRejectedValue(apiError);

      await expect(
        provider.initiateAuth('GB', { address: '0xabc' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.ServerError });

      expect(Logger.error).toHaveBeenCalledWith(
        apiError,
        expect.objectContaining({
          tags: { feature: 'card', provider: 'immersve' },
          context: expect.objectContaining({
            name: 'ImmersveProvider',
            data: expect.objectContaining({
              method: 'initiateAuth',
              network: 'base-sepolia',
              country: 'GB',
              httpStatus: 500,
            }),
          }),
        }),
      );
    });

    it('does not report 401 initiateAuth failures to Sentry', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(401, '/auth/login-init', 'unauthorized'),
      );

      await expect(
        provider.initiateAuth('GB', { address: '0xabc' }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.InvalidCredentials,
      });
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('maps ACCOUNT_DOES_NOT_EXIST to NotFound without Sentry', async () => {
      const { provider, service } = createProvider();
      const apiError = new CardApiError(
        403,
        '/auth/login-init',
        JSON.stringify({ errorCode: 'ACCOUNT_DOES_NOT_EXIST' }),
      );
      service.post.mockRejectedValue(apiError);

      await expect(
        provider.initiateAuth('GB', { address: '0xabc' }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.NotFound,
        statusCode: 403,
        errorCode: 'ACCOUNT_DOES_NOT_EXIST',
      });
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('maps non-API errors to Unknown', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(new Error('boom'));

      await expect(
        provider.initiateAuth('GB', { address: '0xabc' }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.Unknown,
        message: 'boom',
      });
    });
  });

  describe('lookupAccount', () => {
    it('returns found when login-init succeeds with autoSignup false', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        id: 'login-req-1',
        signingChallenge: { message: 'msg' },
      });

      await expect(provider.lookupAccount('0xabc')).resolves.toBe('found');

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-init',
        expect.objectContaining({
          address: '0xabc',
          autoSignup: false,
        }),
      );
    });

    it('returns not_found for ACCOUNT_DOES_NOT_EXIST without Sentry', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(
          403,
          '/auth/login-init',
          JSON.stringify({ errorCode: 'ACCOUNT_DOES_NOT_EXIST' }),
        ),
      );

      await expect(provider.lookupAccount('0xabc')).resolves.toBe('not_found');
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it.each([
      [404, 'missing'],
      [429, 'rate limited'],
      [500, 'down'],
    ])(
      'returns unknown for status %s without a known no-account error code',
      async (status, body) => {
        const { provider, service } = createProvider();
        service.post.mockRejectedValue(
          new CardApiError(status, '/auth/login-init', body),
        );

        await expect(provider.lookupAccount('0xabc')).resolves.toBe('unknown');
        expect(Logger.error).not.toHaveBeenCalled();
      },
    );

    it('returns unknown for network errors without Sentry', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(new Error('network'));

      await expect(provider.lookupAccount('0xabc')).resolves.toBe('unknown');
      expect(Logger.error).not.toHaveBeenCalled();
    });
  });

  describe('submitCredentials', () => {
    const session: CardAuthSession = {
      id: 'login-req-1',
      currentStep: { type: 'siwe', message: 'msg' },
      _metadata: { address: '0xabc' },
    };

    it('rejects non-SIWE credentials', async () => {
      const { provider } = createProvider();
      await expect(
        provider.submitCredentials(session, {
          type: 'email_password',
          email: 'a@b.co',
          password: 'x',
        }),
      ).rejects.toBeInstanceOf(CardProviderError);
    });

    it('completes login and binds cardholderAccountId + address', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        isMfaEnabled: () => true,
      });
      const accessJwt = makeJwt(FIXED_NOW + 60 * 60 * 1000);
      const refreshJwt = makeJwt(FIXED_NOW + 30 * 24 * 60 * 60 * 1000);
      service.post.mockResolvedValue({
        accessToken: accessJwt,
        refreshToken: refreshJwt,
        cardholderAccountId: 'cardholder-1',
      });

      const result = await provider.submitCredentials(session, {
        type: 'siwe',
        signature: '0xsig',
      });

      expect(service.post).toHaveBeenCalledWith(
        '/auth/login-complete?mfa=true',
        {
          loginRequestId: 'login-req-1',
          signature: '0xsig',
        },
      );
      expect(result.done).toBe(true);
      expect(result.tokenSet?.accessToken).toBe(accessJwt);
      expect(result.tokenSet?.providerUserId).toBe('cardholder-1');
      expect(result.tokenSet?.cardholderAccountId).toBe('cardholder-1');
      expect(result.tokenSet?.accountAddress).toBe('0xabc');
      expect(result.tokenSet?.location).toBe('international');
      expect(result.tokenSet?.accessTokenExpiresAt).toBeGreaterThan(FIXED_NOW);
      expect(result.tokenSet?.refreshTokenExpiresAt).toBeGreaterThan(FIXED_NOW);
    });

    it.each([
      ['by default', undefined],
      ['when MFA is disabled', () => false],
    ] as const)(
      'completes SIWE login without MFA %s',
      async (_label, isMfaEnabled) => {
        const { provider, service } = createProvider(PROGRAM_CONFIG, {
          isMfaEnabled,
        });
        const accessJwt = makeJwt(FIXED_NOW + 60 * 60 * 1000);
        service.post.mockResolvedValue({
          accessToken: accessJwt,
          refreshToken: makeJwt(FIXED_NOW + 30 * 24 * 60 * 60 * 1000),
          cardholderAccountId: 'cardholder-1',
        });

        const result = await provider.submitCredentials(session, {
          type: 'siwe',
          signature: '0xsig',
        });

        expect(service.post).toHaveBeenCalledWith('/auth/login-complete', {
          loginRequestId: 'login-req-1',
          signature: '0xsig',
        });
        expect(result.done).toBe(true);
        expect(result.tokenSet?.accessToken).toBe(accessJwt);
        expect(result.tokenSet?.cardholderAccountId).toBe('cardholder-1');
      },
    );

    it('omits refreshTokenExpiresAt when login response has no refresh token', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        accessToken: makeJwt(FIXED_NOW + 60 * 60 * 1000),
        cardholderAccountId: 'cardholder-1',
      });

      const result = await provider.submitCredentials(session, {
        type: 'siwe',
        signature: '0xsig',
      });

      expect(result.tokenSet?.refreshToken).toBeUndefined();
      expect(result.tokenSet?.refreshTokenExpiresAt).toBeUndefined();
    });

    it('uses 0 accessTokenExpiresAt when access JWT cannot be decoded', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        accessToken: 'not-a-jwt',
        refreshToken: 'also-not-a-jwt',
        cardholderAccountId: 'cardholder-1',
      });

      const result = await provider.submitCredentials(session, {
        type: 'siwe',
        signature: '0xsig',
      });

      expect(result.tokenSet?.accessTokenExpiresAt).toBe(0);
      expect(result.tokenSet?.refreshTokenExpiresAt).toBeUndefined();
    });

    it('maps login-complete API failures through mapApiError', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(500, '/auth/login-complete', 'down'),
      );

      await expect(
        provider.submitCredentials(session, {
          type: 'siwe',
          signature: '0xsig',
        }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.ServerError });
    });

    it('returns a method-selection step from the signature call', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        loginRequestId: 'login-req-1',
        nextStep: {
          type: 'select-mfa-method',
          expiresAt: '2024-06-01T12:05:00.000Z',
          mfaOptions: [
            { method: 'phone', maskedDestination: '+64 *****1234' },
            { method: 'email', maskedDestination: 'j***@example.com' },
            { method: 'sms', maskedDestination: 'ignored' },
          ],
        },
      });

      const result = await provider.submitCredentials(session, {
        type: 'siwe',
        signature: '0xsig',
      });

      expect(result).toStrictEqual({
        done: false,
        nextSessionId: 'login-req-1',
        nextStep: {
          type: 'mfa_select',
          options: [
            { method: 'phone', maskedDestination: '+64 *****1234' },
            { method: 'email', maskedDestination: 'j***@example.com' },
          ],
        },
      });
    });

    it('accepts a flat method-selection step', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        nextStep: 'select-mfa-method',
        mfaOptions: [
          { method: 'phone', maskedDestination: '+64 *****1234' },
          { method: 'email', maskedDestination: 'j***@example.com' },
        ],
      });

      const result = await provider.submitCredentials(session, {
        type: 'siwe',
        signature: '0xsig',
      });

      expect(result).toStrictEqual({
        done: false,
        nextStep: {
          type: 'mfa_select',
          options: [
            { method: 'phone', maskedDestination: '+64 *****1234' },
            { method: 'email', maskedDestination: 'j***@example.com' },
          ],
        },
      });
    });

    it('throws AuthRestartRequired when no verified contact is returned', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        nextStep: { type: 'select-mfa-method', mfaOptions: [] },
      });

      await expect(
        provider.submitCredentials(session, {
          type: 'siwe',
          signature: '0xsig',
        }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.AuthRestartRequired,
        errorCode: 'NO_VERIFIED_CONTACT',
      });
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('posts the chosen method and returns the code step', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        loginRequestId: 'login-req-2',
        nextStep: {
          type: 'submit-mfa-code',
          mfaOption: {
            method: 'email',
            maskedDestination: 'j***@example.com',
          },
          expiresAt: '2024-06-01T12:05:00.000Z',
        },
      });

      const result = await provider.submitCredentials(session, {
        type: 'mfa_method',
        method: 'email',
        destination: 'jane@example.com',
      });

      expect(service.post).toHaveBeenCalledWith('/auth/login-complete', {
        loginRequestId: 'login-req-1',
        mfaMethod: 'email',
        mfaDestination: 'jane@example.com',
      });
      expect(result).toStrictEqual({
        done: false,
        nextSessionId: 'login-req-2',
        nextStep: {
          type: 'mfa_code',
          method: 'email',
          maskedDestination: 'j***@example.com',
          expiresAt: Date.parse('2024-06-01T12:05:00.000Z'),
        },
      });
    });

    it('posts the MFA code', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        accessToken: makeJwt(FIXED_NOW + 60 * 60 * 1000),
        cardholderAccountId: 'cardholder-1',
      });

      const result = await provider.submitCredentials(session, {
        type: 'mfa_code',
        code: '123456',
      });

      expect(service.post).toHaveBeenCalledWith('/auth/login-complete', {
        loginRequestId: 'login-req-1',
        mfaCode: '123456',
      });
      expect(result.done).toBe(true);
      expect(result.tokenSet?.cardholderAccountId).toBe('cardholder-1');
    });

    it.each([
      ['MFA_CODE_INVALID', CardProviderErrorCode.InvalidOtp],
      ['MFA_METHOD_MISMATCH', CardProviderErrorCode.MfaDestinationMismatch],
      ['MFA_CODE_EXPIRED', CardProviderErrorCode.AuthRestartRequired],
      ['MFA_ATTEMPTS_EXCEEDED', CardProviderErrorCode.AuthRestartRequired],
      ['CHALLENGE_EXPIRED', CardProviderErrorCode.AuthRestartRequired],
      ['LOGIN_STEP_INVALID', CardProviderErrorCode.AuthRestartRequired],
    ] as const)(
      'maps %s without reporting to Sentry',
      async (errorCode, expectedCode) => {
        const { provider, service } = createProvider();
        service.post.mockRejectedValue(
          new CardApiError(
            403,
            '/auth/login-complete',
            JSON.stringify({ errorCode }),
          ),
        );

        await expect(
          provider.submitCredentials(session, {
            type: 'mfa_code',
            code: '000000',
          }),
        ).rejects.toMatchObject({
          code: expectedCode,
          statusCode: 403,
          errorCode,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      },
    );
  });

  describe('refreshTokens', () => {
    it('throws without a refresh token', async () => {
      const { provider } = createProvider();
      await expect(
        provider.refreshTokens({ ...TOKENS, refreshToken: undefined }),
      ).rejects.toBeInstanceOf(CardProviderError);
    });

    it('exchanges the refresh token and preserves binding fields', async () => {
      const { provider, service } = createProvider();
      const accessJwt = makeJwt(FIXED_NOW + 60 * 60 * 1000);
      service.post.mockResolvedValue({
        accessToken: accessJwt,
        refreshToken: 'new-rt',
      });

      const refreshed = await provider.refreshTokens(TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/auth/token',
        { refreshToken: 'refresh-token', clientApplicationId: 'client-app-1' },
        undefined,
        { origin: 'https://app.immersve.com' },
      );
      expect(refreshed.accessToken).toBe(accessJwt);
      expect(refreshed.providerUserId).toBe('cardholder-1');
      expect(refreshed.cardholderAccountId).toBe('cardholder-1');
      expect(refreshed.accountAddress).toBe('0xabc');
      expect(refreshed.keyringId).toBe(TOKENS.keyringId);
      expect(refreshed.location).toBe('international');
    });

    it('keeps the previous refresh token when the response omits one', async () => {
      const { provider, service } = createProvider();
      const accessJwt = makeJwt(FIXED_NOW + 60 * 60 * 1000);
      service.post.mockResolvedValue({ accessToken: accessJwt });

      const refreshed = await provider.refreshTokens(TOKENS);

      expect(refreshed.refreshToken).toBe('refresh-token');
    });

    it.each([400, 401, 403])(
      'maps refresh rejection status %s to InvalidCredentials',
      async (statusCode) => {
        const { provider, service } = createProvider();
        service.post.mockRejectedValue(
          new CardApiError(statusCode, '/auth/token', 'nope'),
        );

        await expect(provider.refreshTokens(TOKENS)).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
          statusCode,
        });
      },
    );

    it('maps non-auth refresh failures through mapApiError', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(500, '/auth/token', 'down'),
      );

      await expect(provider.refreshTokens(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.ServerError,
      });
    });
  });

  describe('validateTokens', () => {
    it('returns valid when the access token JWT is well within expiry', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW + 60 * 60 * 1000),
        }),
      ).toBe('valid');
    });

    it('returns needs_refresh when access is inside the 5-minute buffer', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW + 2 * 60 * 1000),
          refreshToken: makeJwt(FIXED_NOW + 30 * 24 * 60 * 60 * 1000),
        }),
      ).toBe('needs_refresh');
    });

    it('returns needs_refresh when access expired but refresh usable', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW - 1000),
          refreshToken: makeJwt(FIXED_NOW + 30 * 24 * 60 * 60 * 1000),
        }),
      ).toBe('needs_refresh');
    });

    it('returns needs_refresh when refresh JWT cannot be decoded', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW - 1000),
          refreshToken: 'not-a-jwt',
        }),
      ).toBe('needs_refresh');
    });

    it('returns expired when there is no refresh token', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW - 1000),
          refreshToken: undefined,
        }),
      ).toBe('expired');
    });

    it('returns expired when refresh is inside the 1-hour buffer', () => {
      const { provider } = createProvider();
      expect(
        provider.validateTokens({
          ...TOKENS,
          accessToken: makeJwt(FIXED_NOW - 1000),
          refreshToken: makeJwt(FIXED_NOW + 30 * 60 * 1000),
        }),
      ).toBe('expired');
    });
  });

  describe('logout', () => {
    it('posts /auth/logout with the token set', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({});

      await provider.logout(TOKENS);

      expect(service.post).toHaveBeenCalledWith('/auth/logout', {}, TOKENS);
    });

    it('swallows logout failures and logs them', async () => {
      const { provider, service } = createProvider();
      const error = new Error('logout failed');
      service.post.mockRejectedValue(error);

      await expect(provider.logout(TOKENS)).resolves.toBeUndefined();
      expect(Logger.error).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          tags: { feature: 'card', provider: 'immersve' },
          context: expect.objectContaining({
            name: 'ImmersveProvider',
            data: expect.objectContaining({ method: 'logout' }),
          }),
        }),
      );
    });
  });

  describe('onboarding state machine', () => {
    it('createFundingSource posts with the flag fundingChannelId', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({
        id: 'fs-1',
        network: 'base-sepolia',
        balance: '10',
        balanceCurrency: 'USD',
      });

      const result = await provider.createFundingSource(TOKENS);

      // No funding-channels lookup — the concrete id comes straight from the flag.
      expect(service.get).not.toHaveBeenCalled();
      expect(service.post).toHaveBeenCalledWith(
        '/api/funding-sources',
        {
          accountId: 'cardholder-1',
          fundingChannelId: 'base-channel',
          fundingAddress: '0xabc',
        },
        TOKENS,
      );
      expect(result).toStrictEqual({
        id: 'fs-1',
        network: 'base-sepolia',
        balance: '10',
        balanceCurrency: 'USD',
        fundingChannelId: 'base-channel',
      });
    });

    it('createFundingSource throws when fundingChannelId is unconfigured', async () => {
      const { provider } = createProvider({ cardProgramId: 'p' });
      await expect(provider.createFundingSource(TOKENS)).rejects.toBeInstanceOf(
        CardProviderError,
      );
    });

    it('createFundingSource throws when cardholder binding fields are missing', async () => {
      const { provider } = createProvider();

      await expect(
        provider.createFundingSource({
          ...TOKENS,
          cardholderAccountId: undefined,
          accountAddress: undefined,
        }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.Unknown,
        message:
          'createFundingSource: missing cardholder account id or address',
      });
    });

    it('createFundingSource maps a 403 to Forbidden (not a revoked token) and surfaces the errorCode', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(
          403,
          '/api/funding-sources',
          JSON.stringify({
            statusCode: 403,
            errorCode: 'FUNDING_SOURCE_EXISTS',
          }),
        ),
      );

      await expect(provider.createFundingSource(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.Forbidden,
        statusCode: 403,
        errorCode: 'FUNDING_SOURCE_EXISTS',
      });
    });

    it('maps an MFA 403 on a non-login call to Forbidden and reports it', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(
          403,
          '/api/funding-sources',
          JSON.stringify({ errorCode: 'MFA_CODE_INVALID' }),
        ),
      );

      await expect(provider.createFundingSource(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.Forbidden,
        statusCode: 403,
        errorCode: 'MFA_CODE_INVALID',
      });
      expect(Logger.error).toHaveBeenCalled();
    });

    it('createFundingSource maps API failures', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(409, '/api/funding-sources', 'exists'),
      );

      await expect(provider.createFundingSource(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.Conflict,
      });
    });

    it('getFundingSources GETs the account funding-sources and maps items', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [
          {
            id: 'fs-1',
            network: 'base-sepolia',
            balance: '1000000',
            balanceCurrency: 'USDC',
            fundingChannelId: 'base-channel',
          },
        ],
      });

      const result = await provider.getFundingSources(TOKENS);

      expect(service.get).toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/funding-sources',
        TOKENS,
      );
      expect(result).toStrictEqual([
        {
          id: 'fs-1',
          network: 'base-sepolia',
          balance: '1000000',
          balanceCurrency: 'USDC',
          fundingChannelId: 'base-channel',
        },
      ]);
    });

    it('getFundingSources returns an empty array when there are no items', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({});

      await expect(provider.getFundingSources(TOKENS)).resolves.toStrictEqual(
        [],
      );
    });

    it('getContactDetails returns normalized email and phone values', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        email: { emailAddress: 'cardholder@example.com' },
        phone: { phoneNumber: '+441234567890' },
      });

      const result = await provider.getContactDetails(TOKENS);

      expect(service.get).toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/contact-details',
        TOKENS,
      );
      expect(result).toStrictEqual({
        email: 'cardholder@example.com',
        phone: '+441234567890',
      });
    });

    it('getContactDetails returns undefined values for absent contact fields', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({});

      await expect(provider.getContactDetails(TOKENS)).resolves.toStrictEqual({
        email: undefined,
        phone: undefined,
      });
    });

    it('getContactDetails throws when cardholderAccountId is missing', async () => {
      const { provider } = createProvider();

      await expect(
        provider.getContactDetails({
          ...TOKENS,
          cardholderAccountId: undefined,
        }),
      ).rejects.toMatchObject({
        message: 'getContactDetails: missing cardholder account id',
      });
    });

    it('getContactDetails maps API failures', async () => {
      const { provider, service } = createProvider();
      service.get.mockRejectedValue(
        new CardApiError(403, '/api/accounts/x/contact-details', 'forbidden'),
      );

      await expect(provider.getContactDetails(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.Forbidden,
      });
    });

    it('patchContactDetails PATCHes the account contact-details path', async () => {
      const { provider, service } = createProvider();
      service.patch.mockResolvedValue({});

      await provider.patchContactDetails(
        { email: 'a@b.co', phone: '+441234567890' },
        TOKENS,
      );

      expect(service.patch).toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/contact-details',
        {
          email: { emailAddress: 'a@b.co' },
          phone: { phoneNumber: '+441234567890' },
        },
        TOKENS,
      );
    });

    it('patchContactDetails sends only provided contact fields', async () => {
      const { provider, service } = createProvider();
      service.patch.mockResolvedValue({});

      await provider.patchContactDetails({ email: 'a@b.co' }, TOKENS);

      expect(service.patch).toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/contact-details',
        { email: { emailAddress: 'a@b.co' } },
        TOKENS,
      );
    });

    it('patchContactDetails throws when cardholderAccountId is missing', async () => {
      const { provider } = createProvider();

      await expect(
        provider.patchContactDetails(
          { email: 'a@b.co' },
          { ...TOKENS, cardholderAccountId: undefined },
        ),
      ).rejects.toMatchObject({
        message: 'patchContactDetails: missing cardholder account id',
      });
    });

    it('patchContactDetails maps API failures', async () => {
      const { provider, service } = createProvider();
      service.patch.mockRejectedValue(
        new CardApiError(404, '/api/accounts/x/contact-details', 'missing'),
      );

      await expect(
        provider.patchContactDetails({ email: 'a@b.co' }, TOKENS),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.NotFound });
    });

    it('getSpendingPrerequisites posts cardProgramId + hardcoded constants', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({ prerequisites: [] });

      await provider.getSpendingPrerequisites(
        'fs-1',
        { kycRegion: 'GB', kycRedirectUrl: 'https://app/redirect' },
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/spending-prerequisites',
        expect.objectContaining({
          cardProgramId: 'program-1',
          fundingSourceId: 'fs-1',
          spendableAmount: '1',
          spendableCurrency: 'USD',
          kycType: 'immersve-conducted',
          kycRegion: 'GB',
          kycRedirectUrl: 'https://app/redirect',
          kycHiddenSteps: ['region', 'contact-channels'],
        }),
        TOKENS,
      );
    });

    it('getSpendingPrerequisites uses hardcoded constants when program fields are absent', async () => {
      const { provider, service } = createProvider({
        cardProgramId: 'program-1',
      });
      service.post.mockResolvedValue({ prerequisites: [] });

      await provider.getSpendingPrerequisites('fs-1', {}, TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/api/spending-prerequisites',
        expect.objectContaining({
          spendableAmount: '1',
          spendableCurrency: 'USD',
          kycType: 'immersve-conducted',
        }),
        TOKENS,
      );
    });

    it('getSpendingPrerequisites throws when cardProgramId is unconfigured', async () => {
      const { provider } = createProvider({});

      await expect(
        provider.getSpendingPrerequisites('fs-1', {}, TOKENS),
      ).rejects.toMatchObject({
        message: 'Immersve cardProgramId is not configured',
      });
    });

    it('getSpendingPrerequisites maps API failures', async () => {
      const { provider, service } = createProvider();
      service.post.mockRejectedValue(
        new CardApiError(500, '/api/spending-prerequisites', 'down'),
      );

      await expect(
        provider.getSpendingPrerequisites('fs-1', {}, TOKENS),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.ServerError });
    });

    it('createCard posts cardProgramId + fundingSourceId when the account has no card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });
      service.post.mockResolvedValue({ cardId: 'card-1' });

      const result = await provider.createCard('fs-1', TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards',
        { cardProgramId: 'program-1', fundingSourceId: 'fs-1' },
        TOKENS,
      );
      expect(result.cardId).toBe('card-1');
    });

    it('createCard sends one POST when called concurrently', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });
      service.post.mockResolvedValue({ cardId: 'card-1' });

      const [first, second] = await Promise.all([
        provider.createCard('fs-1', TOKENS),
        provider.createCard('fs-1', TOKENS),
      ]);

      expect(service.post).toHaveBeenCalledTimes(1);
      expect(first.cardId).toBe('card-1');
      expect(second.cardId).toBe('card-1');
    });

    it('createCard returns the card it just created while the card list lags', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });
      service.post.mockResolvedValue({ cardId: 'card-1' });

      await provider.createCard('fs-1', TOKENS);
      const result = await provider.createCard('fs-1', TOKENS);

      expect(service.post).toHaveBeenCalledTimes(1);
      expect(result.cardId).toBe('card-1');
    });

    it('createCard posts a replacement when the just-created card was cancelled', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({
        items: [{ ...activeCard, id: 'card-1', status: 'cancelled' }],
      });
      service.post
        .mockResolvedValueOnce({ cardId: 'card-1' })
        .mockResolvedValueOnce({ cardId: 'card-2' });

      await provider.createCard('fs-1', TOKENS);
      const result = await provider.createCard('fs-1', TOKENS);

      expect(service.post).toHaveBeenCalledTimes(2);
      expect(result.cardId).toBe('card-2');
    });

    it('createCard posts again once the created card window has passed', async () => {
      jest.useFakeTimers();
      try {
        const { provider, service } = createProvider();
        service.get.mockResolvedValue({ items: [] });
        service.post
          .mockResolvedValueOnce({ cardId: 'card-1' })
          .mockResolvedValueOnce({ cardId: 'card-2' });

        await provider.createCard('fs-1', TOKENS);
        jest.advanceTimersByTime(5 * 60 * 1000 + 1);
        const result = await provider.createCard('fs-1', TOKENS);

        expect(service.post).toHaveBeenCalledTimes(2);
        expect(result.cardId).toBe('card-2');
      } finally {
        jest.useRealTimers();
      }
    });

    it('createCard posts again after a failed create', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });
      service.post
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce({ cardId: 'card-1' });

      await expect(provider.createCard('fs-1', TOKENS)).rejects.toThrow();
      const result = await provider.createCard('fs-1', TOKENS);

      expect(service.post).toHaveBeenCalledTimes(2);
      expect(result.cardId).toBe('card-1');
    });

    it('createCard reuses the existing card instead of issuing a duplicate', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [activeCard] });

      const result = await provider.createCard('fs-1', TOKENS);

      expect(result.cardId).toBe('card-1');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('createCard reuses a frozen card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [{ ...activeCard, isBlocked: true }],
      });

      const result = await provider.createCard('fs-1', TOKENS);

      expect(result.cardId).toBe('card-1');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('createCard ignores cancelled cards', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [{ ...activeCard, status: 'cancelled' }],
      });
      service.post.mockResolvedValue({ cardId: 'card-2' });

      const result = await provider.createCard('fs-1', TOKENS);

      expect(result.cardId).toBe('card-2');
      expect(service.post).toHaveBeenCalled();
    });

    it('createCard does not post when the card lookup fails', async () => {
      const { provider, service } = createProvider();
      service.get.mockRejectedValue(
        new CardApiError(500, '/api/cards', 'down'),
      );

      await expect(provider.createCard('fs-1', TOKENS)).rejects.toThrow();
      expect(service.post).not.toHaveBeenCalled();
    });

    it('createCard maps API failures', async () => {
      const { provider, service } = createProvider();
      const apiError = new CardApiError(500, '/api/cards', 'down');
      service.get.mockResolvedValue({ items: [] });
      service.post.mockRejectedValue(apiError);

      await expect(provider.createCard('fs-1', TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.ServerError,
      });
      expect(Logger.error).toHaveBeenCalledWith(
        apiError,
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'createCard',
              fundingSourceId: 'fs-1',
              httpStatus: 500,
            }),
          }),
        }),
      );
    });

    it('getResumeCardInfo returns null when the account has no card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });

      await expect(provider.getResumeCardInfo(TOKENS)).resolves.toBeNull();
    });

    it('getResumeCardInfo returns the card program and funding sources', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation((path: string) => {
        if (path.includes('/cards?')) {
          return Promise.resolve({
            items: [
              {
                id: 'card-1',
                accountId: 'cardholder-1',
                type: 'virtual',
                createdAt: '2024-01-02T00:00:00.000Z',
                modifiedAt: '2024-01-02T00:00:00.000Z',
                expiresAt: '2029-01-01T00:00:00.000Z',
                isBlocked: false,
                status: 'active',
                fundingSourceIds: ['fs-arbitrum'],
              },
            ],
          });
        }
        if (path === '/api/cards/card-1') {
          return Promise.resolve({
            id: 'card-1',
            cardProgramId: 'program-arbitrum',
            fundingSourceIds: ['fs-arbitrum'],
            status: 'active',
            isBlocked: false,
          });
        }
        return Promise.resolve({});
      });

      await expect(provider.getResumeCardInfo(TOKENS)).resolves.toStrictEqual({
        cardProgramId: 'program-arbitrum',
        fundingSourceIds: ['fs-arbitrum'],
      });
    });

    it('getResumeCardInfo maps API failures', async () => {
      const { provider, service } = createProvider();
      service.get.mockRejectedValue(
        new CardApiError(500, '/api/accounts/cardholder-1/cards', 'down'),
      );

      await expect(provider.getResumeCardInfo(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.ServerError,
      });
    });
  });

  describe('capabilities (card-read)', () => {
    it('reveals sensitive details inline and hides funding limits', () => {
      const { provider } = createProvider();
      expect(provider.capabilities.supportsSensitiveDetailsView).toBe(true);
      expect(provider.capabilities.supportsFundingLimits).toBe(false);
      expect(provider.capabilities.supportsPinView).toBe(false);
      expect(provider.capabilities.supportsPinSet).toBe(true);
      expect(provider.capabilities.supportsTravel).toBe(false);
      expect(provider.capabilities.supportsContactDetails).toBe(true);
    });
  });

  const activeCardDetail = {
    ...activeCard,
    cardholderName: 'John Doe',
    unfreezeAllowed: false,
  };

  const fundingSourceDetail = {
    id: 'fs-1',
    accountId: 'cardholder-1',
    balance: '1000000',
    balanceCurrency: 'USDC',
    network: 'base-sepolia',
    externalId: '0xwallet',
    purpose: 'card-funding',
  };

  const routeGet =
    (responses: {
      cards?: unknown;
      cardDetail?: unknown;
      fundingSource?: unknown;
      fundingSources?: unknown;
      kycProfile?: unknown | Error;
    }) =>
    (path: string) => {
      if (path.endsWith('/kyc-profile')) {
        return responses.kycProfile instanceof Error
          ? Promise.reject(responses.kycProfile)
          : Promise.resolve(responses.kycProfile ?? {});
      }
      if (path.includes('/cards?')) return Promise.resolve(responses.cards);
      if (path.includes('/funding-source/'))
        return Promise.resolve(responses.fundingSource);
      if (path.includes('/funding-sources'))
        return Promise.resolve(responses.fundingSources);
      if (path.startsWith('/api/cards/'))
        return Promise.resolve(responses.cardDetail);
      return Promise.resolve({});
    };

  describe('getCardHomeData', () => {
    it('returns a provisioning alert without creating a card when the account has none', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [] },
          fundingSources: { items: [fundingSourceDetail] },
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      // Card creation is not a read-path side effect (gated ImmersveFundingApproval owns it).
      expect(service.post).not.toHaveBeenCalled();
      // No funding-sources lookup either — the read path stays pure.
      expect(service.get).not.toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/funding-sources',
        TOKENS,
      );
      expect(data.card).toBeNull();
      expect(data.walletProvisioning).toBeNull();
      expect(data.alerts).toStrictEqual([
        { type: 'card_provisioning', dismissable: false },
      ]);
    });

    it('maps the KYC profile region to supportRegion without setting account', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
          kycProfile: { id: 'kyc-1', accountId: 'cardholder-1', region: 'gb' },
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(service.get).toHaveBeenCalledWith(
        '/api/accounts/cardholder-1/kyc-profile',
        TOKENS,
      );
      expect(data.supportRegion).toBe('GB');
      expect(data.account).toBeNull();
    });

    it('returns the region for users still onboarding without a card', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [] },
          kycProfile: { region: 'NZ' },
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.supportRegion).toBe('NZ');
      expect(data.account).toBeNull();
      expect(data.alerts).toStrictEqual([
        { type: 'card_provisioning', dismissable: false },
      ]);
    });

    it('falls back to the card regionCode when the KYC profile call fails', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, regionCode: 'gb' }] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
          kycProfile: new CardApiError(
            403,
            '/api/accounts/cardholder-1/kyc-profile',
            'forbidden',
          ),
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card).not.toBeNull();
      expect(data.supportRegion).toBe('GB');
      expect(data.account).toBeNull();
    });

    it('leaves supportRegion null when neither the KYC profile nor the card has a region', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
          kycProfile: new Error('network down'),
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card).not.toBeNull();
      expect(data.supportRegion).toBeNull();
      expect(data.account).toBeNull();
    });

    it('shares one card list request between concurrent callers', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(routeGet({ cards: { items: [] } }));
      const cardListCalls = (): unknown[][] =>
        service.get.mock.calls.filter(([path]: [string]) =>
          path.includes('/cards?'),
        );

      await Promise.all([
        provider.getCardHomeData('0xabc', TOKENS),
        provider.getResumeCardInfo(TOKENS),
      ]);
      expect(cardListCalls()).toHaveLength(1);

      await provider.getResumeCardInfo(TOKENS);
      expect(cardListCalls()).toHaveLength(2);
    });

    it('returns a provisioning alert for a card that is still being created', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, status: 'created' }] },
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(service.post).not.toHaveBeenCalled();
      expect(data.card).toBeNull();
      expect(data.alerts).toStrictEqual([
        { type: 'card_provisioning', dismissable: false },
      ]);
    });

    it('maps an active card with its funding asset and an add_funds action', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card).toStrictEqual({
        id: 'card-1',
        status: CardStatus.ACTIVE,
        type: CardType.VIRTUAL,
        lastFour: '1234',
        holderName: 'John Doe',
        isFreezable: true,
        regionCode: undefined,
        hasPin: true,
      });
      expect(data.primaryFundingAsset).toStrictEqual({
        symbol: 'USDC',
        name: 'USDC',
        address: BASE_SEPOLIA_USDC_TOKEN_ADDRESS,
        walletAddress: '0xwallet',
        decimals: 6,
        chainId: 'eip155:84532',
        spendableBalance: '',
        spendingCap: '',
        priority: 0,
        status: FundingAssetStatus.Active,
        assumeUsdParity: true,
      });
      expect(data.actions).toStrictEqual([
        { type: 'add_funds', enabled: true },
      ]);
      expect(data.walletProvisioning).toEqual({
        eligible: true,
        cardholderName: 'John Doe',
        lastFour: '1234',
        network: 'MASTERCARD',
        primaryAccountIdentifier: '91ad6fea3b52ca58d60d7fd310f789ec',
      });
      expect(typeof data.walletProvisioning?.primaryAccountIdentifier).toBe(
        'string',
      );
    });

    it('keeps the add_funds action for a frozen card', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: {
            ...activeCardDetail,
            isBlocked: true,
            unfreezeAllowed: true,
          },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card?.status).toBe(CardStatus.FROZEN);
      expect(data.actions).toStrictEqual([
        { type: 'add_funds', enabled: true },
      ]);
    });

    it('omits the add_funds action for a blocked card', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: {
            ...activeCardDetail,
            isBlocked: true,
            unfreezeAllowed: false,
          },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card?.status).toBe(CardStatus.BLOCKED);
      expect(data.actions).toStrictEqual([]);
    });

    it('maps a Money account funding source to vmUSD on Monad', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        findFundingChannelById: (channelId: string) =>
          channelId === MONEY_ACCOUNT_CHANNEL.fundingChannelId
            ? MONEY_ACCOUNT_CHANNEL
            : null,
      });
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'monad-mainnet',
            fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
            fundingAddress: moneyAccountAddress,
            balanceCurrency: 'USDC',
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '30.0',
        allowance: '15.0',
        spendableBalance: '15',
      });

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        MONEY_ACCOUNT_CHANNEL.tokenAddress,
        moneyAccountAddress,
        MONEY_ACCOUNT_CHANNEL.spenderAddress,
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        symbol: 'vmUSD',
        address: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
        walletAddress: moneyAccountAddress,
        fundingSourceType: 'moneyAccount',
        chainId: 'eip155:143',
        decimals: 6,
        spendableBalance: '15',
        spendingCap: '15.0',
        status: FundingAssetStatus.Active,
      });
    });

    it('reads a Money account allowance from externalId when fundingAddress is absent', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        findFundingChannelById: (channelId: string) =>
          channelId === MONEY_ACCOUNT_CHANNEL.fundingChannelId
            ? MONEY_ACCOUNT_CHANNEL
            : null,
      });
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'monad-mainnet',
            fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
            fundingAddress: undefined,
            externalId: moneyAccountAddress,
            balanceCurrency: 'USDC',
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '30.0',
        allowance: '15.0',
        spendableBalance: '15',
      });

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        MONEY_ACCOUNT_CHANNEL.tokenAddress,
        moneyAccountAddress,
        MONEY_ACCOUNT_CHANNEL.spenderAddress,
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        walletAddress: moneyAccountAddress,
      });
    });

    it('reads a wallet-channel allowance from externalId, not the signed-in address', async () => {
      const fundingAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        findFundingChannelById: (channelId: string) =>
          channelId === LINEA_USDC_CHANNEL.fundingChannelId
            ? LINEA_USDC_CHANNEL
            : null,
      });
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'linea-mainnet',
            fundingChannelId: LINEA_USDC_CHANNEL.fundingChannelId,
            fundingAddress: undefined,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '10.0',
        allowance: '4.0',
        spendableBalance: '4',
      });

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        LINEA_USDC_CHANNEL.tokenAddress,
        fundingAddress,
        LINEA_USDC_CHANNEL.spenderAddress,
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        walletAddress: fundingAddress,
        fundingSourceType: 'wallet',
        spendableBalance: '4',
      });
    });

    it('logs a missing spender instead of treating it as a zero balance', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '',
        spendingCap: '',
      });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'resolveOnChainSpendableBalance: funding channel is missing a spender',
        }),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'resolveOnChainSpendableBalance',
            }),
          }),
        }),
      );
    });

    it('throws a non-auth card fetch error instead of returning empty data', async () => {
      const { provider, service } = createProvider();
      service.get.mockRejectedValue(new Error('down'));

      await expect(provider.getCardHomeData('0xabc', TOKENS)).rejects.toThrow(
        'down',
      );
    });

    it('rethrows an auth error from the card fetch', async () => {
      const { provider, service } = createProvider();
      const unauthorized = Object.assign(new Error('unauthorized'), {
        statusCode: 401,
      });
      service.get.mockRejectedValue(unauthorized);

      await expect(provider.getCardHomeData('0xabc', TOKENS)).rejects.toBe(
        unauthorized,
      );
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('throws when a funding source fetch fails', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation((path: string) => {
        if (path.includes('/cards?')) {
          return Promise.resolve({ items: [activeCard] });
        }
        if (path.startsWith('/api/cards/')) {
          return Promise.resolve(activeCardDetail);
        }
        if (path.includes('/funding-source/')) {
          return Promise.reject(new Error('funding down'));
        }
        return Promise.resolve({});
      });

      await expect(provider.getCardHomeData('0xabc', TOKENS)).rejects.toThrow(
        'funding down',
      );
    });

    it('logs when a Money account funding source has no address', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        findFundingChannelById: (channelId: string) =>
          channelId === MONEY_ACCOUNT_CHANNEL.fundingChannelId
            ? MONEY_ACCOUNT_CHANNEL
            : null,
      });
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'monad-mainnet',
            fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
            fundingAddress: undefined,
            externalId: undefined,
          },
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({ method: 'mapFundingSource' }),
          }),
        }),
      );
      expect(data.primaryFundingAsset).toMatchObject({ walletAddress: '' });
    });

    it('prepareMoneyAccountLink rejects a prerequisite spender that is not the channel spender', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        findFundingChannelById: (channelId: string) =>
          channelId === MONEY_ACCOUNT_CHANNEL.fundingChannelId
            ? MONEY_ACCOUNT_CHANNEL
            : null,
        getSelectedCountry: () => 'NZ',
      });
      service.get.mockResolvedValue({ items: [] });
      service.post.mockImplementation((path: string) => {
        if (path === '/api/funding-sources') {
          return Promise.resolve({
            id: 'fs-money',
            network: 'monad-mainnet',
          });
        }
        if (path === '/api/spending-prerequisites') {
          return Promise.resolve({
            prerequisites: [
              {
                status: 'action-required',
                actionType: 'smart_contract_write',
                params: {
                  params: {
                    _spender: '0x1111111111111111111111111111111111111111',
                  },
                },
              },
            ],
          });
        }
        return Promise.resolve({});
      });

      await expect(
        provider.prepareMoneyAccountLink(
          {
            moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
            amountHuman: '1',
          },
          TOKENS,
        ),
      ).rejects.toThrow(
        'Money account approve spender does not match the funding channel',
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.objectContaining({
          fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
          fundingAddress: '0x000000000000000000000000000000000000dEaD',
        }),
        TOKENS,
      );
    });

    it('prepareMoneyAccountLink keeps the channel spender when the prerequisite matches in another case', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });
      service.get.mockResolvedValue({ items: [] });
      service.post.mockImplementation((path: string) => {
        if (path === '/api/funding-sources') {
          return Promise.resolve({
            id: 'fs-money',
            network: 'monad-mainnet',
          });
        }
        if (path === '/api/spending-prerequisites') {
          return Promise.resolve({
            prerequisites: [
              {
                status: 'action-required',
                actionType: 'smart_contract_write',
                params: {
                  params: {
                    _spender:
                      MONEY_ACCOUNT_CHANNEL.spenderAddress.toLowerCase(),
                  },
                },
              },
            ],
          });
        }
        return Promise.resolve({});
      });

      const preparation = await provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
          amountHuman: '1',
        },
        TOKENS,
      );

      expect(preparation.spender).toBe(MONEY_ACCOUNT_CHANNEL.spenderAddress);
    });

    it('prepareMoneyAccountLink reuses a source only when its funding address matches', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });
      service.get.mockResolvedValue({
        items: [
          {
            id: 'fs-siwe',
            fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
            fundingAddress: '0x1111111111111111111111111111111111111111',
          },
          {
            id: 'fs-money',
            fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
            fundingAddress: moneyAccountAddress.toLowerCase(),
          },
        ],
      });
      service.post.mockResolvedValue({ prerequisites: [] });

      const preparation = await provider.prepareMoneyAccountLink(
        { moneyAccountAddress, amountHuman: '1' },
        TOKENS,
      );

      expect(service.post).not.toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.anything(),
        expect.anything(),
      );
      expect(preparation.context).toEqual({ fundingSourceId: 'fs-money' });
      expect(preparation.approvals).toBeUndefined();
    });

    const ADDRESS = '0x000000000000000000000000000000000000dEaD';
    const PREMIUM_TOKEN = '0x2222222222222222222222222222222222222222';
    const PREMIUM_SPENDER = '0x4444444444444444444444444444444444444444';
    interface Listed {
      id: string;
      fundingChannelId: string;
      fundingAddress: string;
    }
    const owned = (id: string, fundingChannelId: string): Listed => ({
      id,
      fundingChannelId,
      fundingAddress: ADDRESS,
    });
    const premiumChannel: ImmersveFundingChannel = {
      ...MONEY_ACCOUNT_CHANNEL,
      fundingChannelId: 'premium-channel',
      tokenAddress: PREMIUM_TOKEN,
      spenderAddress: PREMIUM_SPENDER,
    };
    const openSources = (
      items: Listed[],
      premium: ImmersveFundingChannel | null = premiumChannel,
    ): ReturnType<typeof createProvider> => {
      const built = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getMoneyAccountVaultChannels: () => ({
          standard: MONEY_ACCOUNT_CHANNEL,
          premium,
        }),
        getSelectedCountry: () => 'NZ',
      });
      built.service.get.mockResolvedValue({ items });
      return built;
    };

    it('prepareMoneyAccountLink approves both vaults and creates only the funded source', async () => {
      const { provider, service } = openSources([]);
      service.post.mockResolvedValue({
        id: 'fs-premium',
        network: 'monad-mainnet',
      });

      const preparation = await provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: ADDRESS,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
        },
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.objectContaining({
          fundingChannelId: 'premium-channel',
          fundingAddress: ADDRESS,
        }),
        TOKENS,
      );
      expect(preparation.approvals).toEqual([
        expect.objectContaining({
          vault: 'standard',
          tokenAddress: MONEY_ACCOUNT_CHANNEL.tokenAddress,
        }),
        expect.objectContaining({
          vault: 'premium',
          tokenAddress: PREMIUM_TOKEN,
        }),
      ]);
      expect(preparation.context).toEqual({ fundingSourceId: 'fs-premium' });
    });

    it('prepareMoneyAccountLink leaves the funding sources of a linked card alone', async () => {
      const { provider, service } = openSources([]);

      const preparation = await provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: ADDRESS,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
          linkedCard: true,
        },
        TOKENS,
      );

      expect(service.get).not.toHaveBeenCalled();
      expect(service.post).not.toHaveBeenCalled();
      expect(preparation.context).toEqual({ linkedCard: true });
      expect(preparation.approvals?.map(({ vault }) => vault)).toEqual([
        'standard',
        'premium',
      ]);
    });

    it('prepareMoneyAccountLink rejects a linked card without a premium channel', async () => {
      const { provider, service } = openSources([], null);

      await expect(
        provider.prepareMoneyAccountLink(
          {
            moneyAccountAddress: ADDRESS,
            amountHuman: '1',
            approveBothVaults: true,
            fundedVault: 'premium',
            linkedCard: true,
          },
          TOKENS,
        ),
      ).rejects.toThrow('Premium vault funding channel is unavailable');

      expect(service.post).not.toHaveBeenCalled();
    });

    it('completeMoneyAccountLink does not create a card for a linked card', async () => {
      const { provider, service } = openSources([]);

      await provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: ADDRESS,
          amountHuman: '1',
          txHash: '0xpremium',
          context: { linkedCard: true },
        },
        TOKENS,
      );

      expect(service.post).not.toHaveBeenCalled();
    });

    it('prepareMoneyAccountLink stays on one source when the second vault channel is missing', async () => {
      const { provider, service } = openSources([], null);
      service.post.mockImplementation(async (path: string) => {
        if (path === '/api/funding-sources') {
          return { id: 'fs-standard', network: 'monad-mainnet' };
        }
        return { prerequisites: [] };
      });

      const preparation = await provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: ADDRESS,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
        },
        TOKENS,
      );

      expect(preparation.approvals).toBeUndefined();
      expect(preparation.tokenAddress).toBe(MONEY_ACCOUNT_CHANNEL.tokenAddress);
    });

    it('approves the premium token when a plain link reuses that source', async () => {
      const { provider, service } = openSources([
        owned('fs-premium', 'premium-channel'),
      ]);
      service.post.mockResolvedValue({ prerequisites: [] });

      const preparation = await provider.prepareMoneyAccountLink(
        { moneyAccountAddress: ADDRESS, amountHuman: '1' },
        TOKENS,
      );

      expect(
        service.post.mock.calls.some(
          ([path]) => path === '/api/funding-sources',
        ),
      ).toBe(false);
      expect(preparation).toMatchObject({
        tokenAddress: PREMIUM_TOKEN,
        spender: PREMIUM_SPENDER,
        context: { fundingSourceId: 'fs-premium' },
      });
    });

    it.each([
      [
        'reuses an existing money source id',
        [owned('fs-premium', 'premium-channel')],
        { existingId: 'fs-premium' },
        'fs-premium',
      ],
      [
        'reuses the one Money source when a later request uses the country channel',
        [owned('fs-premium', 'premium-channel')],
        { fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId },
        'fs-premium',
      ],
      [
        'reuses the unique source when the stored id is stale',
        [owned('fs-current', MONEY_ACCOUNT_CHANNEL.fundingChannelId)],
        { existingId: 'fs-stale' },
        'fs-current',
      ],
    ])('%s', async (_label, items, options, id): Promise<void> => {
      const { provider, service } = openSources(items);
      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        options,
      );
      expect(source.id).toBe(id);
      expect(service.post).not.toHaveBeenCalled();
    });

    it('keeps the card source after a second Money source exists', async () => {
      const { provider, service } = openSources([
        owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
        owned('fs-premium', 'premium-channel'),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        {
          existingId: 'fs-premium',
          fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
        },
      );

      expect(source.id).toBe('fs-premium');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('reuses the funded vault when another Money source already exists', async () => {
      const { provider, service } = openSources([
        owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
        owned('fs-premium', 'premium-channel'),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        { fundedVault: 'premium' },
      );

      expect(source.id).toBe('fs-premium');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('reuses the only Money source when explicit vault prefers another channel', async () => {
      const { provider, service } = openSources([
        owned('fs-premium', 'premium-channel'),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        {
          explicitVault: true,
          fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
        },
      );

      expect(source.id).toBe('fs-premium');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('reuses the only Money source when explicit vault has a stale id', async () => {
      const { provider, service } = openSources([
        owned('fs-current', 'premium-channel'),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        {
          explicitVault: true,
          existingId: 'fs-stale',
          fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
        },
      );

      expect(source.id).toBe('fs-current');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('reuses the only Money source when creation is not allowed', async () => {
      const { provider, service } = openSources([
        owned('fs-premium', 'premium-channel'),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        {
          reuseOnly: true,
          fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
        },
      );

      expect(source.id).toBe('fs-premium');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('does not create a source when creation is not allowed and none exist', async () => {
      const { provider, service } = openSources([]);

      await expect(
        provider.resolveMoneyAccountFundingSource(ADDRESS, TOKENS, {
          reuseOnly: true,
          fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
        }),
      ).rejects.toThrow(/unavailable/);
      expect(service.post).not.toHaveBeenCalled();
    });

    it('reuses the only Money source when the funded vault has none', async () => {
      const { provider, service } = openSources([
        owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
      ]);

      const source = await provider.resolveMoneyAccountFundingSource(
        ADDRESS,
        TOKENS,
        { fundedVault: 'premium' },
      );

      expect(source.id).toBe('fs-standard');
      expect(service.post).not.toHaveBeenCalled();
    });

    it('prepareMoneyAccountLink rejects a source with no channel before reading prerequisites', async () => {
      const { provider, service } = openSources([]);
      jest
        .spyOn(provider, 'resolveMoneyAccountFundingSource')
        .mockResolvedValue({
          id: 'fs-premium',
          network: 'monad-mainnet',
        });

      await expect(
        provider.prepareMoneyAccountLink(
          {
            moneyAccountAddress: ADDRESS,
            amountHuman: '1',
            approveBothVaults: true,
            fundedVault: 'premium',
          },
          TOKENS,
        ),
      ).rejects.toThrow(
        'Money account approve spender does not match the funding channel',
      );
      expect(service.post).not.toHaveBeenCalled();
    });

    it('approves both vaults from the only source on the other vault', async () => {
      const { provider, service } = openSources([
        owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
      ]);
      service.post.mockImplementation(async (path: string) => {
        if (path === '/api/spending-prerequisites') {
          return {
            prerequisites: [
              {
                status: 'action-required',
                actionType: 'smart_contract_write',
                params: {
                  params: { _spender: MONEY_ACCOUNT_CHANNEL.spenderAddress },
                },
              },
            ],
          };
        }
        return {};
      });

      const preparation = await provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: ADDRESS,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
        },
        TOKENS,
      );

      expect(
        service.post.mock.calls.some(
          ([path]) => path === '/api/funding-sources',
        ),
      ).toBe(false);
      expect(preparation.context).toEqual({ fundingSourceId: 'fs-standard' });
      expect(preparation.approvals).toEqual([
        expect.objectContaining({
          vault: 'standard',
          tokenAddress: MONEY_ACCOUNT_CHANNEL.tokenAddress,
          spender: MONEY_ACCOUNT_CHANNEL.spenderAddress,
        }),
        expect.objectContaining({
          vault: 'premium',
          tokenAddress: PREMIUM_TOKEN,
          spender: PREMIUM_SPENDER,
        }),
      ]);
    });

    it('rejects a source on the other vault when its spender disagrees', async () => {
      const { provider, service } = openSources([
        owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
      ]);
      service.post.mockImplementation(async (path: string) => {
        if (path === '/api/spending-prerequisites') {
          return {
            prerequisites: [
              {
                status: 'action-required',
                actionType: 'smart_contract_write',
                params: { params: { _spender: PREMIUM_SPENDER } },
              },
            ],
          };
        }
        return {};
      });

      await expect(
        provider.prepareMoneyAccountLink(
          {
            moneyAccountAddress: ADDRESS,
            amountHuman: '1',
            approveBothVaults: true,
            fundedVault: 'premium',
          },
          TOKENS,
        ),
      ).rejects.toThrow(
        'Money account approve spender does not match the funding channel',
      );

      expect(
        service.post.mock.calls.some(
          ([path]) => path === '/api/funding-sources',
        ),
      ).toBe(false);
    });

    it('prepareMoneyAccountLink rejects a funded spender the prerequisites disagree with', async () => {
      const { provider, service } = openSources([]);
      service.post.mockImplementation(async (path: string) => {
        if (path === '/api/funding-sources') {
          return Promise.resolve({
            id: 'fs-premium',
            network: 'monad-mainnet',
            fundingChannelId: 'premium-channel',
          });
        }
        if (path === '/api/spending-prerequisites') {
          return Promise.resolve({
            prerequisites: [
              {
                status: 'action-required',
                actionType: 'smart_contract_write',
                params: {
                  params: {
                    _spender: '0x1111111111111111111111111111111111111111',
                  },
                },
              },
            ],
          });
        }
        return Promise.resolve({});
      });

      await expect(
        provider.prepareMoneyAccountLink(
          {
            moneyAccountAddress: ADDRESS,
            amountHuman: '1',
            approveBothVaults: true,
            fundedVault: 'premium',
          },
          TOKENS,
        ),
      ).rejects.toThrow(
        'Money account approve spender does not match the funding channel',
      );
    });

    it.each([
      [
        'does not create a source while two Money sources match',
        [
          owned('fs-standard', MONEY_ACCOUNT_CHANNEL.fundingChannelId),
          owned('fs-premium', 'premium-channel'),
        ],
        { fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId },
        /ambiguous/,
      ],
      [
        'waits instead of creating a source when the stored id is not listed yet',
        [],
        { existingId: 'fs-pending' },
        /not indexed/,
      ],
      [
        'rejects a plain link when two Money sources are off the country channel',
        [owned('fs-a', 'premium-channel'), owned('fs-b', 'premium-channel')],
        undefined,
        /ambiguous/,
      ],
    ])('%s', async (_label, items, options, message): Promise<void> => {
      const { provider, service } = openSources(items);
      await expect(
        provider.resolveMoneyAccountFundingSource(ADDRESS, TOKENS, options),
      ).rejects.toThrow(message);
      expect(service.post).not.toHaveBeenCalled();
    });

    it('prepareMoneyAccountLink reuses a source listed with externalId', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });
      service.get.mockResolvedValue({
        items: [
          {
            id: 'fs-money',
            fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
            externalId: moneyAccountAddress.toLowerCase(),
          },
        ],
      });
      service.post.mockResolvedValue({ prerequisites: [] });

      const preparation = await provider.prepareMoneyAccountLink(
        { moneyAccountAddress, amountHuman: '1' },
        TOKENS,
      );

      expect(service.post).not.toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.anything(),
        expect.anything(),
      );
      expect(preparation.context).toEqual({ fundingSourceId: 'fs-money' });
    });

    it('prepareMoneyAccountLink creates a funding source only once across a retry', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });
      let listCalls = 0;
      service.get.mockImplementation(() => {
        listCalls += 1;
        if (listCalls === 1) {
          return Promise.resolve({ items: [] });
        }
        return Promise.resolve({
          items: [
            {
              id: 'fs-money',
              fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
              externalId: moneyAccountAddress,
            },
          ],
        });
      });
      service.post.mockImplementation((path: string) => {
        if (path === '/api/funding-sources') {
          return Promise.resolve({ id: 'fs-money', network: 'monad-mainnet' });
        }
        return Promise.resolve({ prerequisites: [] });
      });

      const params = { moneyAccountAddress, amountHuman: '1' };
      await provider.prepareMoneyAccountLink(params, TOKENS);
      const second = await provider.prepareMoneyAccountLink(params, TOKENS);

      const fundingPosts = service.post.mock.calls.filter(
        (call) => call[0] === '/api/funding-sources',
      );
      expect(fundingPosts).toHaveLength(1);
      expect(second.context).toEqual({ fundingSourceId: 'fs-money' });
    });

    it('resolveMoneyAccountFundingSource reuses a source whose address matches in another case', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
      });
      service.get.mockResolvedValue({
        items: [
          {
            id: 'fs-other',
            fundingChannelId: 'other-channel',
            fundingAddress: moneyAccountAddress,
          },
          {
            id: 'fs-money',
            fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
            fundingAddress: moneyAccountAddress.toLowerCase(),
          },
        ],
      });

      const source = await provider.resolveMoneyAccountFundingSource(
        moneyAccountAddress,
        TOKENS,
      );

      expect(service.post).not.toHaveBeenCalled();
      expect(source.id).toBe('fs-money');
    });

    it('resolveMoneyAccountFundingSource creates a source with the Money account address', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
      });
      service.get.mockResolvedValue({ items: [] });
      service.post.mockResolvedValue({
        id: 'fs-new',
        network: 'monad-mainnet',
      });

      const source = await provider.resolveMoneyAccountFundingSource(
        moneyAccountAddress,
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.objectContaining({ fundingAddress: moneyAccountAddress }),
        TOKENS,
      );
      expect(source.id).toBe('fs-new');
    });

    it('resolveMoneyAccountFundingSource throws when the channel is not a Money account channel', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => LINEA_USDC_CHANNEL,
      });

      await expect(
        provider.resolveMoneyAccountFundingSource(
          '0x000000000000000000000000000000000000dEaD',
          TOKENS,
        ),
      ).rejects.toThrow(
        'Money account card delegation is not supported for this provider',
      );
      expect(service.get).not.toHaveBeenCalled();
    });

    it('prepareMoneyAccountLink creates a source when the existing one funds another address', async () => {
      const moneyAccountAddress = '0x000000000000000000000000000000000000dEaD';
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        getSelectedCountry: () => 'NZ',
      });
      service.get.mockResolvedValue({
        items: [
          {
            id: 'fs-siwe',
            fundingChannelId: MONEY_ACCOUNT_CHANNEL.fundingChannelId,
            fundingAddress: '0x1111111111111111111111111111111111111111',
          },
        ],
      });
      service.post.mockImplementation((path: string) => {
        if (path === '/api/funding-sources') {
          return Promise.resolve({ id: 'fs-new', network: 'monad-mainnet' });
        }
        return Promise.resolve({ prerequisites: [] });
      });

      const preparation = await provider.prepareMoneyAccountLink(
        { moneyAccountAddress, amountHuman: '1' },
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/funding-sources',
        expect.objectContaining({ fundingAddress: moneyAccountAddress }),
        TOKENS,
      );
      expect(preparation.context).toEqual({ fundingSourceId: 'fs-new' });
    });

    it('completeMoneyAccountLink creates a card when prerequisites are active', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
        findFundingChannelById: (channelId: string) =>
          channelId === MONEY_ACCOUNT_CHANNEL.fundingChannelId
            ? MONEY_ACCOUNT_CHANNEL
            : null,
      });
      service.get.mockResolvedValue({ items: [] });
      service.post.mockImplementation((path: string) => {
        if (path === '/api/spending-prerequisites') {
          return Promise.resolve({
            prerequisites: [{ status: 'ok', actionType: 'noop' }],
          });
        }
        if (path === '/api/cards') {
          return Promise.resolve({ cardId: 'card-new' });
        }
        return Promise.resolve({});
      });

      await provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
          amountHuman: '1',
          txHash: '0xtx',
          context: { fundingSourceId: 'fs-money' },
        },
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards',
        expect.objectContaining({ fundingSourceId: 'fs-money' }),
        TOKENS,
      );
    });

    it('completeMoneyAccountLink logs and skips card creation when the funding source id is missing', async () => {
      const { provider, service } = createProvider(PROGRAM_CONFIG, {
        getFundingChannel: () => MONEY_ACCOUNT_CHANNEL,
      });

      await provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
          amountHuman: '1',
          txHash: '0xtx',
          context: {},
        },
        TOKENS,
      );

      expect(service.post).not.toHaveBeenCalled();
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'completeMoneyAccountLink',
            }),
          }),
        }),
      );
    });

    it('maps missing cardholder fields to empty strings for an active card', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: {
            items: [
              {
                ...activeCard,
                panLast4: undefined,
                seriesId: undefined,
              },
            ],
          },
          cardDetail: {
            ...activeCardDetail,
            cardholderName: undefined,
            panLast4: undefined,
            seriesId: undefined,
          },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.walletProvisioning).toEqual({
        eligible: true,
        cardholderName: '',
        lastFour: '',
        network: 'MASTERCARD',
        primaryAccountIdentifier: undefined,
      });
    });

    it('marks a blocked card ineligible for wallet provisioning', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, isBlocked: true }] },
          cardDetail: { ...activeCardDetail, isBlocked: true },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.walletProvisioning).toEqual(
        expect.objectContaining({
          eligible: false,
          cardholderName: 'John Doe',
          lastFour: '1234',
        }),
      );
    });

    it('passes cardholderName through without sanitizing', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: {
            ...activeCardDetail,
            cardholderName: "José O'Brien",
          },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.walletProvisioning?.cardholderName).toBe("José O'Brien");
    });

    it('copies regionCode onto the provisioning country', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, regionCode: 'nz' }] },
          cardDetail: { ...activeCardDetail, regionCode: 'nz' },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.walletProvisioning).toEqual(
        expect.objectContaining({ countryCode: 'NZ' }),
      );
      expect(data.walletProvisioning).not.toHaveProperty('cardProcessor');
    });

    it('uses the list regionCode when card detail omits it', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, regionCode: 'AU' }] },
          cardDetail: { ...activeCardDetail, regionCode: undefined },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card?.regionCode).toBe('AU');
      expect(data.walletProvisioning).toEqual(
        expect.objectContaining({ countryCode: 'AU' }),
      );
    });

    it('maps regionCode from Immersve card detail onto CardHomeData.card', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, regionCode: 'GB' }] },
          cardDetail: { ...activeCardDetail, regionCode: 'GB' },
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card?.regionCode).toBe('GB');
    });

    it('falls back to LIST regionCode when card detail omits it', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [{ ...activeCard, regionCode: 'AU' }] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card?.regionCode).toBe('AU');
    });

    it('throws non-auth errors instead of returning empty data', async () => {
      const { provider, service } = createProvider();
      service.get.mockRejectedValue(
        new CardApiError(500, '/api/accounts/cardholder-1/cards', 'boom'),
      );

      await expect(
        provider.getCardHomeData('0xabc', TOKENS),
      ).rejects.toBeInstanceOf(CardApiError);
    });

    it('populates spendableBalance as min(wallet, allowance) when spender is configured', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const tokensWithAddress: CardAuthTokens = {
        ...TOKENS,
        accountAddress: fundingAddress,
      };
      const { provider, service } = createProvider(PROGRAM_CONFIG_WITH_SPENDER);
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '30.0',
        allowance: '15.0',
        spendableBalance: '15',
      });

      const data = await provider.getCardHomeData(
        fundingAddress,
        tokensWithAddress,
      );

      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        BASE_SEPOLIA_USDC_TOKEN_ADDRESS,
        fundingAddress,
        '0x2222222222222222222222222222222222222222',
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '15',
        spendingCap: '15.0',
        status: FundingAssetStatus.Active,
        walletAddress: fundingAddress,
      });
    });

    it('uses wallet balance when it is lower than the allowance', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const tokensWithAddress: CardAuthTokens = {
        ...TOKENS,
        accountAddress: fundingAddress,
      };
      const { provider, service } = createProvider(PROGRAM_CONFIG_WITH_SPENDER);
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '10.0',
        allowance: '100.0',
        spendableBalance: '10',
      });

      const data = await provider.getCardHomeData(
        fundingAddress,
        tokensWithAddress,
      );

      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '10',
        spendingCap: '100.0',
      });
    });

    it('falls back to empty spendableBalance when the on-chain read fails', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const tokensWithAddress: CardAuthTokens = {
        ...TOKENS,
        accountAddress: fundingAddress,
      };
      const { provider, service } = createProvider(PROGRAM_CONFIG_WITH_SPENDER);
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockRejectedValue(
        new Error('rpc unavailable'),
      );

      const data = await provider.getCardHomeData(
        fundingAddress,
        tokensWithAddress,
      );

      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '',
        spendingCap: '',
        status: FundingAssetStatus.Active,
      });
    });

    it('skips the on-chain read when spenderAddress is unset', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(mockReadErc20AllowanceAndBalance).not.toHaveBeenCalled();
      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '',
        spendingCap: '',
      });
    });

    it('raises allowance_revoked and keeps the card when spendingCap is a numeric zero', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const tokensWithAddress: CardAuthTokens = {
        ...TOKENS,
        accountAddress: fundingAddress,
      };
      const { provider, service } = createProvider(PROGRAM_CONFIG_WITH_SPENDER);
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '30.0',
        allowance: '0.0',
        spendableBalance: '0',
      });

      const data = await provider.getCardHomeData(
        fundingAddress,
        tokensWithAddress,
      );

      // The cardholder still has a card — surfacing it as provisioning would
      // send Card Home into the onboarding reconcile loop.
      expect(data.card).toMatchObject({ id: 'card-1' });
      expect(data.alerts).toStrictEqual([
        { type: 'allowance_revoked', dismissable: false },
      ]);
      expect(data.actions).toStrictEqual([]);
      expect(data.primaryFundingAsset).toMatchObject({
        spendingCap: '0.0',
        spendableBalance: '0',
      });
      expect(data.fundingAssets).toHaveLength(1);
    });

    describe('kyc_action_required', () => {
      const kycPrereqs = {
        prerequisites: [
          {
            stage: 'kyc',
            status: 'action-required',
            actionType: 'follow_kyc_url',
            ctaHint: 'KYC_INFORMATION_NEEDED',
            params: { kycUrl: 'https://kyc' },
          },
        ],
      };
      const prerequisitesCalls = (service: { post: jest.Mock }) =>
        service.post.mock.calls.filter(
          ([path]: [string]) => path === '/api/spending-prerequisites',
        );

      it('adds the alert when Immersve asks a cardholder with a card to verify again', async () => {
        const { provider, service } = createProvider();
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: fundingSourceDetail,
            kycProfile: { region: 'gb' },
          }),
        );
        service.post.mockResolvedValue(kycPrereqs);

        const data = await provider.getCardHomeData('0xabc', TOKENS);

        expect(service.post).toHaveBeenCalledWith(
          '/api/spending-prerequisites',
          expect.objectContaining({ fundingSourceId: 'fs-1', kycRegion: 'GB' }),
          TOKENS,
        );
        expect(data.card).toMatchObject({ id: 'card-1' });
        expect(data.alerts).toStrictEqual([
          { type: 'kyc_action_required', dismissable: false },
        ]);
      });

      it('adds the alert next to allowance_revoked', async () => {
        const fundingAddress = '0x1111111111111111111111111111111111111111';
        const { provider, service } = createProvider(
          PROGRAM_CONFIG_WITH_SPENDER,
        );
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: {
              ...fundingSourceDetail,
              externalId: fundingAddress,
            },
            kycProfile: { region: 'GB' },
          }),
        );
        service.post.mockResolvedValue(kycPrereqs);
        mockReadErc20AllowanceAndBalance.mockResolvedValue({
          balance: '30.0',
          allowance: '0.0',
          spendableBalance: '0',
        });

        const data = await provider.getCardHomeData(fundingAddress, {
          ...TOKENS,
          accountAddress: fundingAddress,
        });

        expect(data.alerts).toStrictEqual([
          { type: 'allowance_revoked', dismissable: false },
          { type: 'kyc_action_required', dismissable: false },
        ]);
      });

      it('adds no alert when every prerequisite is ok', async () => {
        const { provider, service } = createProvider();
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: fundingSourceDetail,
            kycProfile: { region: 'GB' },
          }),
        );
        service.post.mockResolvedValue({
          prerequisites: [{ stage: 'kyc', status: 'ok' }],
        });

        const data = await provider.getCardHomeData('0xabc', TOKENS);

        expect(data.alerts).toStrictEqual([]);
      });

      it('still returns the card when the prerequisites check fails', async () => {
        const { provider, service } = createProvider();
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: fundingSourceDetail,
            kycProfile: { region: 'GB' },
          }),
        );
        service.post.mockRejectedValue(new Error('network down'));

        const data = await provider.getCardHomeData('0xabc', TOKENS);

        expect(data.card).toMatchObject({ id: 'card-1' });
        expect(data.alerts).toStrictEqual([]);
      });

      it('falls back to the selected country when the KYC profile has no region', async () => {
        const { provider, service } = createProvider(PROGRAM_CONFIG, {
          getSelectedCountry: () => 'NZ',
        });
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: fundingSourceDetail,
          }),
        );
        service.post.mockResolvedValue(kycPrereqs);

        await provider.getCardHomeData('0xabc', TOKENS);

        expect(service.post).toHaveBeenCalledWith(
          '/api/spending-prerequisites',
          expect.objectContaining({ kycRegion: 'NZ' }),
          TOKENS,
        );
      });

      it('skips the check without a region', async () => {
        const { provider, service } = createProvider();
        service.get.mockImplementation(
          routeGet({
            cards: { items: [activeCard] },
            cardDetail: activeCardDetail,
            fundingSource: fundingSourceDetail,
          }),
        );

        const data = await provider.getCardHomeData('0xabc', TOKENS);

        expect(prerequisitesCalls(service)).toHaveLength(0);
        expect(data.alerts).toStrictEqual([]);
      });

      it.each([
        ['no card', { items: [] }],
        [
          'a card still being created',
          { items: [{ ...activeCard, status: 'created' }] },
        ],
      ])('skips the check for %s', async (_label, cards) => {
        const { provider, service } = createProvider();
        service.get.mockImplementation(
          routeGet({ cards, kycProfile: { region: 'GB' } }),
        );

        await provider.getCardHomeData('0xabc', TOKENS);

        expect(prerequisitesCalls(service)).toHaveLength(0);
      });
    });

    it('does not treat an empty spendingCap as revoked', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: fundingSourceDetail,
        }),
      );

      const data = await provider.getCardHomeData('0xabc', TOKENS);

      expect(data.card).not.toBeNull();
      expect(data.alerts).toStrictEqual([]);
      expect(data.primaryFundingAsset).toMatchObject({
        spendingCap: '',
      });
    });

    it('reads on-chain allowance on Arbitrum Sepolia for arbitrum-sepolia funding', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const tokensWithAddress: CardAuthTokens = {
        ...TOKENS,
        accountAddress: fundingAddress,
      };
      const { provider, service } = createProvider(PROGRAM_CONFIG_WITH_SPENDER);
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'arbitrum-sepolia',
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '20.0',
        allowance: '8.0',
        spendableBalance: '8',
      });

      const data = await provider.getCardHomeData(
        fundingAddress,
        tokensWithAddress,
      );

      expect(ethers.providers.StaticJsonRpcProvider).toHaveBeenCalledWith(
        { url: ARBITRUM_SEPOLIA_RPC_URL, skipFetchSetup: true },
        { name: 'arbitrum-sepolia', chainId: 421614 },
      );
      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        ARBITRUM_SEPOLIA_USDC_TOKEN_ADDRESS,
        fundingAddress,
        '0x2222222222222222222222222222222222222222',
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '8',
        spendingCap: '8.0',
        chainId: 'eip155:421614',
      });
    });

    it('reads on-chain allowance through the channel RPC for a network without a built-in RPC', async () => {
      const fundingAddress = '0x1111111111111111111111111111111111111111';
      const { provider, service } = createProvider(
        PROGRAM_CONFIG_WITH_SPENDER,
        {
          getFundingChannel: () => LINEA_USDC_CHANNEL,
          findFundingChannelById: (channelId) =>
            channelId === LINEA_USDC_CHANNEL.fundingChannelId
              ? LINEA_USDC_CHANNEL
              : null,
        },
      );
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: activeCardDetail,
          fundingSource: {
            ...fundingSourceDetail,
            network: 'linea-mainnet',
            fundingChannelId: LINEA_USDC_CHANNEL.fundingChannelId,
            externalId: fundingAddress,
          },
        }),
      );
      mockReadErc20AllowanceAndBalance.mockResolvedValue({
        balance: '20.0',
        allowance: '8.0',
        spendableBalance: '8',
      });

      const data = await provider.getCardHomeData(fundingAddress, {
        ...TOKENS,
        accountAddress: fundingAddress,
      });

      expect(ethers.providers.StaticJsonRpcProvider).toHaveBeenCalledWith(
        { url: 'https://linea.example', skipFetchSetup: true },
        { name: 'linea-mainnet', chainId: 59144 },
      );
      expect(mockReadErc20AllowanceAndBalance).toHaveBeenCalledWith(
        expect.anything(),
        LINEA_USDC_CHANNEL.tokenAddress,
        fundingAddress,
        LINEA_USDC_CHANNEL.spenderAddress,
        6,
      );
      expect(data.primaryFundingAsset).toMatchObject({
        spendableBalance: '8',
        chainId: 'eip155:59144',
      });
    });
  });

  describe('getCardDetails', () => {
    it('throws NoCard when the account has no card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });

      await expect(provider.getCardDetails(TOKENS)).rejects.toMatchObject({
        code: CardProviderErrorCode.NoCard,
      });
    });

    it('maps isBlocked + unfreezeAllowed to FROZEN', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: {
            ...activeCardDetail,
            isBlocked: true,
            unfreezeAllowed: true,
          },
        }),
      );

      const card = await provider.getCardDetails(TOKENS);
      expect(card.status).toBe(CardStatus.FROZEN);
      expect(card.isFreezable).toBe(true);
    });

    it('maps isBlocked without unfreezeAllowed to BLOCKED', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: { items: [activeCard] },
          cardDetail: {
            ...activeCardDetail,
            isBlocked: true,
            unfreezeAllowed: false,
          },
        }),
      );

      const card = await provider.getCardDetails(TOKENS);
      expect(card.status).toBe(CardStatus.BLOCKED);
      expect(card.isFreezable).toBe(false);
    });
  });

  describe('resolveCurrentCard selection', () => {
    it('prefers an active card over a created one and skips cancelled cards', async () => {
      const { provider, service } = createProvider();
      service.get.mockImplementation(
        routeGet({
          cards: {
            items: [
              { ...activeCard, id: 'cancelled', status: 'cancelled' },
              { ...activeCard, id: 'created', status: 'created' },
              { ...activeCard, id: 'active', status: 'active' },
            ],
          },
          cardDetail: { ...activeCardDetail, id: 'active' },
          fundingSource: fundingSourceDetail,
        }),
      );

      await provider.getCardHomeData('0xabc', TOKENS);

      expect(service.get).toHaveBeenCalledWith('/api/cards/active', TOKENS);
    });
  });

  describe('freezeCard / unfreezeCard', () => {
    it('freezeCard posts to the freeze endpoint', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({});

      await provider.freezeCard('card-1', TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards/card-1/freeze',
        {},
        TOKENS,
      );
    });

    it('unfreezeCard posts to the unfreeze endpoint', async () => {
      const { provider, service } = createProvider();
      service.post.mockResolvedValue({});

      await provider.unfreezeCard('card-1', TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards/card-1/unfreeze',
        {},
        TOKENS,
      );
    });
  });

  describe('getCardSensitiveDetails', () => {
    it('exchanges a pan-token and fetches the callback URL without a bearer token', async () => {
      const { provider, service } = createProvider();
      const callbackUrl =
        'https://api-sec.immersve.com/api/cards/secure?tokenId=abc';
      service.get.mockImplementation((path: string) => {
        if (path.includes('/cards?')) {
          return Promise.resolve({ items: [activeCard] });
        }
        return Promise.resolve({
          pan: '1234123412345678',
          cvv2: '123',
          expiry: '202501',
          embossedName: 'DOE/JOHN',
        });
      });
      service.post.mockResolvedValue({
        tokenId: 'token-1',
        callbackUrl,
      });

      const details = await provider.getCardSensitiveDetails(TOKENS);

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards/card-1/pan-token',
        {},
        TOKENS,
      );
      expect(service.get).toHaveBeenLastCalledWith(callbackUrl);
      expect(details).toStrictEqual({
        pan: '1234123412345678',
        cvv2: '123',
        expiry: '202501',
        embossedName: 'DOE/JOHN',
      });
    });

    it('throws NoCard when there is no card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });

      await expect(
        provider.getCardSensitiveDetails(TOKENS),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.NoCard });
    });
  });

  describe('setCardPin', () => {
    it('posts to the secure host set-pin endpoint', async () => {
      const { provider, service } = createProvider();
      service.request.mockResolvedValue({});

      await provider.setCardPin('card-1', '1337', TOKENS);

      expect(service.request).toHaveBeenCalledWith(
        '/api/cards/card-1/set-pin',
        expect.objectContaining({
          method: 'POST',
          body: { newPin: '1337' },
          tokenSet: TOKENS,
          baseURL: 'https://test-sec.immersve.com',
        }),
      );
    });

    it('prefers feature-flag secureApiBaseUrl over config', async () => {
      const { provider, service } = createProvider({
        ...PROGRAM_CONFIG,
        secureApiBaseUrl: 'https://ff-sec.example.com',
      });
      service.request.mockResolvedValue({});

      await provider.setCardPin('card-1', '2468', TOKENS);

      expect(service.request).toHaveBeenCalledWith(
        '/api/cards/card-1/set-pin',
        expect.objectContaining({
          baseURL: 'https://ff-sec.example.com',
        }),
      );
    });

    it('maps INVALID_PIN_FORMAT to Forbidden with errorCode', async () => {
      const { provider, service } = createProvider();
      service.request.mockRejectedValue(
        new CardApiError(
          403,
          '/api/cards/card-1/set-pin',
          JSON.stringify({ errorCode: 'INVALID_PIN_FORMAT' }),
        ),
      );

      await expect(
        provider.setCardPin('card-1', '1111', TOKENS),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.Forbidden,
        errorCode: 'INVALID_PIN_FORMAT',
      });
      expect(Logger.error).toHaveBeenCalled();
    });
  });

  describe('listTransactions', () => {
    const rawTx = {
      id: '4e4607f1',
      description: 'Air NZ Online Auckland',
      accountId: 'cardholder-1',
      status: 'cleared' as const,
      cardId: 'card-1',
      amount: '31412',
      currency: 'USD',
      acquirerAmount: '31412',
      acquirerCurrency: 'NZD',
      feeAmount: '12',
      transactionDate: '2022-11-09T03:24:15.182Z',
      processedDate: '2022-11-09T03:24:15.182Z',
      reference: '1000000178145',
      cardAcceptor: {
        city: 'Auckland',
        countryCode: 'NZ',
        name: 'Air NZ Online',
      },
      creditDebitIndicator: 'debit' as const,
      paymentType: 'purchase' as const,
    };

    it('maps amounts from minor units and cardAcceptor fields', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [rawTx],
        pageInfo: { nextCursor: 'abc' },
      });

      const page = await provider.listTransactions({}, TOKENS);

      expect(service.get).toHaveBeenCalledWith(
        expect.stringContaining(
          '/api/accounts/cardholder-1/transactions?statuses=all',
        ),
        TOKENS,
      );
      expect(page.items[0]).toMatchObject({
        id: '4e4607f1',
        status: 'completed',
        type: 'purchase',
        billingAmount: { value: '314.12', currency: 'USD' },
        originalAmount: { value: '314.12', currency: 'NZD' },
        feeAmount: { value: '0.12', currency: 'USDC' },
        merchant: {
          name: 'Air NZ Online',
          city: 'Auckland',
          countryCode: 'NZ',
        },
        fundingSources: [],
      });
      expect(page.nextCursor).toBeDefined();
    });

    it('maps failureReason to failed status', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [{ ...rawTx, status: 'init', failureReason: 'cvv-invalid' }],
      });

      const page = await provider.listTransactions({}, TOKENS);

      expect(page.items[0]).toMatchObject({
        status: 'failed',
        declineReason: { code: 'cvv-invalid' },
      });
      expect(page.nextCursor).toBeUndefined();
    });

    it('maps holding status to completed', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [{ ...rawTx, status: 'holding' }],
      });

      const page = await provider.listTransactions({}, TOKENS);

      expect(page.items[0].status).toBe('completed');
    });

    it('omits the merchant amount when the acquirer amount is zero', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [
          {
            id: 'tx-reversed-brl',
            description: 'FIME BRAZIL LTDA SAO PAULO BRA',
            accountId: 'cardholder-1',
            cardId: 'card-1',
            amount: '0',
            currency: 'USD',
            feeAmount: '0',
            status: 'reversed' as const,
            transactionDate: '2026-10-21T16:24:18.523Z',
            cardAcceptor: {
              name: 'FIME BRAZIL LTDA',
              city: 'SAO PAULO',
              countryCode: 'BRA',
            },
            reference: '1000298208517',
            acquirerAmount: '0',
            acquirerCurrency: 'BRL',
            creditDebitIndicator: 'debit' as const,
            paymentType: 'purchase' as const,
          },
        ],
      });

      const page = await provider.listTransactions({}, TOKENS);

      expect(page.items[0]).toMatchObject({
        status: 'reversed',
        billingAmount: { value: '0', currency: 'USD' },
      });
      expect(page.items[0].originalAmount).toBeUndefined();
      expect(page.items[0].feeAmount).toBeUndefined();
    });

    it('maps a holding purchase from minor units without a second currency line', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        items: [
          {
            ...rawTx,
            id: 'tx-holding-usd',
            status: 'holding' as const,
            amount: '50',
            currency: 'USD',
            acquirerAmount: '50',
            acquirerCurrency: 'USD',
            feeAmount: '0',
          },
        ],
      });

      const page = await provider.listTransactions({}, TOKENS);

      expect(page.items[0]).toMatchObject({
        status: 'completed',
        billingAmount: { value: '0.5', currency: 'USD' },
      });
      expect(page.items[0].originalAmount).toBeUndefined();
    });

    it('throws when cardholderAccountId is missing', async () => {
      const { provider } = createProvider();
      const tokensWithoutAccount = {
        ...TOKENS,
        cardholderAccountId: undefined,
      };

      await expect(
        provider.listTransactions({}, tokensWithoutAccount),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Unknown });
    });
  });

  describe('getTransaction', () => {
    it('includes PAN fields from the detail endpoint', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({
        id: 'tx-1',
        description: 'Air NZ',
        accountId: 'cardholder-1',
        status: 'cleared',
        cardId: 'card-1',
        amount: '100',
        currency: 'USD',
        transactionDate: '2022-11-09T03:24:15.182Z',
        reference: 'ref',
        cardAcceptor: { name: 'Air NZ', city: 'AKL', countryCode: 'NZ' },
        paymentType: 'purchase',
        panFirst6: '123456',
        panLast6: '7890',
      });

      const details = await provider.getTransaction('tx-1', TOKENS);

      expect(service.get).toHaveBeenCalledWith(
        '/api/transactions/tx-1',
        TOKENS,
      );
      expect(details).toMatchObject({
        cardFirstSix: '123456',
        cardLastFour: '7890',
      });
    });
  });

  describe('createApplePayProvisioningRequest', () => {
    const params = {
      nonce: 'nonce-b64',
      nonceSignature: 'sig-b64',
      certificates: ['leaf-b64', 'intermediate-b64'],
    };

    it('posts the PassKit payload verbatim and returns the encrypted pass', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [activeCard] });
      service.post.mockResolvedValue({
        encryptedPassData: 'enc',
        activationData: 'act',
        ephemeralPublicKey: 'epk',
      });

      const result = await provider.createApplePayProvisioningRequest(
        params,
        TOKENS,
      );

      expect(service.post).toHaveBeenCalledWith(
        '/api/cards/card-1/provision/apple-pay',
        {
          certChain: params.certificates,
          nonce: params.nonce,
          nonceSignature: params.nonceSignature,
        },
        TOKENS,
      );
      expect(result).toEqual({
        encryptedPassData: 'enc',
        activationData: 'act',
        ephemeralPublicKey: 'epk',
      });
    });

    it('maps a 400 APPLE_PAY_PAYLOAD_INVALID to InvalidRequest', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [activeCard] });
      service.post.mockRejectedValue(
        new CardApiError(
          400,
          '/api/cards/card-1/provision/apple-pay',
          JSON.stringify({ errorCode: 'APPLE_PAY_PAYLOAD_INVALID' }),
        ),
      );

      await expect(
        provider.createApplePayProvisioningRequest(params, TOKENS),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.InvalidRequest,
        errorCode: 'APPLE_PAY_PAYLOAD_INVALID',
      });
    });

    it('throws NoCard when the account has no card', async () => {
      const { provider, service } = createProvider();
      service.get.mockResolvedValue({ items: [] });

      await expect(
        provider.createApplePayProvisioningRequest(params, TOKENS),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.NoCard,
      });
      expect(service.post).not.toHaveBeenCalled();
    });

    it.each([
      [
        'encryptedPassData',
        { activationData: 'act', ephemeralPublicKey: 'epk' },
      ],
      [
        'activationData',
        { encryptedPassData: 'enc', ephemeralPublicKey: 'epk' },
      ],
      [
        'ephemeralPublicKey',
        { encryptedPassData: 'enc', activationData: 'act' },
      ],
    ])(
      'throws ServerError when %s is missing from the response',
      async (_field, response) => {
        const { provider, service } = createProvider();
        service.get.mockResolvedValue({ items: [activeCard] });
        service.post.mockResolvedValue(response);

        await expect(
          provider.createApplePayProvisioningRequest(params, TOKENS),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
      },
    );
  });
});
