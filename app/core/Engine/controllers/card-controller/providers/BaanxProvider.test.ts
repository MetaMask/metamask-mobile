import axios, { isAxiosError } from 'axios';
import { BaanxService, CardApiError } from '../services/BaanxService';
import { CardStatus, CardType } from '../../../../../components/UI/Card/types';
import {
  CardAccountStatus,
  CardAction,
  CardDetails,
  CardFundingAsset,
  CardMerchantCategory,
  CardProviderErrorCode,
  CardProviderIds,
  CardTransactionStatus,
  CardTransactionType,
  FundingAssetStatus,
  isCardAuthTokenError,
  type CardAuthTokens,
} from '../provider-types';
import { encodeCardCursor } from '../utils/transactionCursor';
import { BaanxProvider } from './BaanxProvider';
import type { CardFeatureFlag } from '../../../../../selectors/featureFlagController/card';
import Logger from '../../../../../util/Logger';

jest.mock('axios');
jest.mock('../../../../../util/Logger');
jest.mock('ethers', () => {
  const actual = jest.requireActual('ethers');
  return {
    ...actual,
    ethers: {
      ...actual.ethers,
      providers: {
        ...actual.ethers.providers,
        StaticJsonRpcProvider: jest.fn(),
      },
    },
  };
});

const mockAxiosCreate = axios.create as jest.Mock;
const mockRequest = jest.fn();
const FIXED_NOW = new Date('2024-06-01T12:00:00.000Z').getTime();

beforeEach(() => {
  jest.clearAllMocks();
  mockAxiosCreate.mockReturnValue({ request: mockRequest });
});

const createService = () =>
  new BaanxService({ apiKey: 'test-api-key', baseUrl: 'https://api.test.com' });

describe('BaanxService', () => {
  describe('constructor', () => {
    it('creates axios instance with baseURL and default headers', () => {
      createService();

      expect(mockAxiosCreate).toHaveBeenCalledWith({
        baseURL: 'https://api.test.com',
        timeout: 15_000,
        headers: {
          'Content-Type': 'application/json',
          'x-client-key': 'test-api-key',
        },
      });
    });
  });

  describe('request', () => {
    it('sends GET request with x-us-env header', async () => {
      mockRequest.mockResolvedValue({ data: { result: 'ok' } });
      const service = createService();

      const result = await service.get('/v1/test');

      expect(result).toStrictEqual({ result: 'ok' });
      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/v1/test',
          method: 'GET',
          headers: expect.objectContaining({ 'x-us-env': 'false' }),
        }),
      );
    });

    it('sets x-us-env to true when location is us', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();

      service.setLocation('us');
      await service.get('/v1/test');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });

    it('adds Authorization header when tokenSet is provided', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();

      await service.get('/v1/test', {
        accessToken: 'test-token',
        accessTokenExpiresAt: FIXED_NOW + 3_600_000,
        location: 'us',
      });

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
        }),
      );
    });

    it('sends POST request with body data', async () => {
      mockRequest.mockResolvedValue({ data: { id: '123' } });
      const service = createService();

      const result = await service.post('/v1/create', { name: 'test' });

      expect(result).toStrictEqual({ id: '123' });
      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/v1/create',
          method: 'POST',
          data: { name: 'test' },
        }),
      );
    });

    it('sends PUT request', async () => {
      mockRequest.mockResolvedValue({ data: { updated: true } });
      const service = createService();

      const result = await service.put('/v1/update', { id: '1' });

      expect(result).toStrictEqual({ updated: true });
      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'PUT' }),
      );
    });

    it('throws CardApiError with status, path, and body on HTTP error', async () => {
      const axiosError = new Error('Request failed') as Error & {
        isAxiosError: boolean;
        response: { status: number; data: string };
      };
      axiosError.isAxiosError = true;
      axiosError.response = { status: 401, data: 'Unauthorized' };

      mockRequest.mockRejectedValue(axiosError);
      (isAxiosError as unknown as jest.Mock).mockReturnValue(true);
      const service = createService();

      await expect(service.get('/v1/test')).rejects.toMatchObject({
        statusCode: 401,
        path: '/v1/test',
        responseBody: 'Unauthorized',
      });
    });

    it('throws CardApiError with 408 on timeout', async () => {
      const axiosError = new Error('timeout') as Error & {
        isAxiosError: boolean;
        code: string;
        response: undefined;
      };
      axiosError.isAxiosError = true;
      axiosError.code = 'ECONNABORTED';
      axiosError.response = undefined;

      mockRequest.mockRejectedValue(axiosError);
      (isAxiosError as unknown as jest.Mock).mockReturnValue(true);
      const service = createService();

      await expect(service.get('/v1/slow')).rejects.toMatchObject({
        statusCode: 408,
        responseBody: '',
      });
    });

    it('re-throws non-axios errors', async () => {
      mockRequest.mockRejectedValue(new TypeError('Network failure'));
      (isAxiosError as unknown as jest.Mock).mockReturnValue(false);
      const service = createService();

      await expect(service.get('/v1/test')).rejects.toThrow(TypeError);
    });
  });

  describe('location', () => {
    it('defaults to international', () => {
      const service = createService();

      expect(service.location).toBe('international');
    });

    it('updates via setLocation', () => {
      const service = createService();

      service.setLocation('us');

      expect(service.location).toBe('us');
    });
  });

  describe('per-request location override', () => {
    it('uses x-us-env:true when location:us is passed to get(), regardless of currentLocation', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();
      // currentLocation is 'international' (default)

      await service.get('/v1/test', undefined, 'us');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });

    it('uses x-us-env:false when location:international is passed to get(), even after setLocation(us)', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();
      service.setLocation('us');

      await service.get('/v1/test', undefined, 'international');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'false' }),
        }),
      );
    });

    it('falls back to currentLocation when no per-request location is given', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();
      service.setLocation('us');

      await service.get('/v1/test');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });

    it('post() threads per-request location through correctly', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();

      await service.post('/v1/test', {}, undefined, 'us');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });

    it('put() threads per-request location through correctly', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();

      await service.put('/v1/test', {}, undefined, 'us');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });

    it('uses token-embedded location (us) over currentLocation (international) when no explicit location arg', async () => {
      mockRequest.mockResolvedValue({ data: {} });
      const service = createService();
      // currentLocation defaults to 'international'

      // Pass a tokenSet with location:'us' but no explicit location arg
      await service.get('/v1/test', {
        accessToken: 'tok',
        accessTokenExpiresAt: FIXED_NOW + 3_600_000,
        location: 'us',
      });

      expect(mockRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-us-env': 'true' }),
        }),
      );
    });
  });
});

describe('BaanxProvider', () => {
  describe('buildActions', () => {
    const provider = new BaanxProvider({ service: {} as BaanxService });
    const buildActions = (
      asset: CardFundingAsset | null,
      card: CardDetails | null,
      account: CardAccountStatus | null,
    ) =>
      (
        provider as unknown as {
          buildActions: (
            asset: CardFundingAsset | null,
            card: CardDetails | null,
            account: CardAccountStatus | null,
          ) => CardAction[];
        }
      ).buildActions(asset, card, account);

    const asset: CardFundingAsset = {
      symbol: 'USDC',
      name: 'USD Coin',
      address: '0xusdc',
      walletAddress: '0xwallet',
      decimals: 6,
      chainId: 'eip155:59144',
      spendableBalance: '100',
      spendingCap: '100',
      priority: 1,
      status: FundingAssetStatus.Active,
    };

    const account: CardAccountStatus = {
      verificationStatus: 'VERIFIED',
      countryOfResidence: 'US',
      holderName: 'Test User',
      shippingAddress: null,
      usState: 'CA',
      createdAt: '2025-01-01T00:00:00.000Z',
    };

    const card: CardDetails = {
      id: 'card-1',
      status: CardStatus.ACTIVE,
      type: CardType.VIRTUAL,
      lastFour: '1234',
      isFreezable: true,
    };

    it('keeps add funds available when the card is frozen', () => {
      expect(
        buildActions(asset, { ...card, status: CardStatus.FROZEN }, account),
      ).toStrictEqual([{ type: 'add_funds', enabled: true }]);
    });

    it('does not show add funds when the card is blocked', () => {
      expect(
        buildActions(asset, { ...card, status: CardStatus.BLOCKED }, account),
      ).toStrictEqual([]);
    });
  });

  describe('generateCardDelegationSignatureMessage', () => {
    const provider = new BaanxProvider({ service: {} as BaanxService });
    const ADDRESS = '0x000000000000000000000000000000000000dEaD';
    const NONCE = 'nonce-xyz';

    it('builds the EVM SIWE message with chain id parsed from CAIP and an Expiration Time', () => {
      const message = provider.generateCardDelegationSignatureMessage({
        network: 'monad',
        address: ADDRESS,
        nonce: NONCE,
        caipChainId: 'eip155:143',
      });

      expect(message).toContain('sign in with your Ethereum account');
      expect(message).toContain(ADDRESS);
      expect(message).toContain('Chain ID: 143');
      expect(message).toContain(`Nonce: ${NONCE}`);
      expect(message).toMatch(/Issued At: \S+/);
      expect(message).toMatch(/Expiration Time: \S+/);
    });

    it('falls back to Linea (59144) when caipChainId has no numeric segment for EVM', () => {
      const message = provider.generateCardDelegationSignatureMessage({
        network: 'linea',
        address: ADDRESS,
        nonce: NONCE,
        caipChainId: 'eip155',
      });

      expect(message).toContain('Chain ID: 59144');
    });

    it('builds the Solana SIWE message with chain id 1, no Expiration Time, and Solana wording', () => {
      const message = provider.generateCardDelegationSignatureMessage({
        network: 'solana',
        address: ADDRESS,
        nonce: NONCE,
      });

      expect(message).toContain('sign in with your Solana account');
      expect(message).toContain(ADDRESS);
      expect(message).toContain('Chain ID: 1');
      expect(message).toContain(`Nonce: ${NONCE}`);
      expect(message).toMatch(/Issued At: \S+/);
      expect(message).not.toContain('Expiration Time');
    });
  });

  describe('buildSupportedTokens', () => {
    const LINEA_CHAIN_ID = 'eip155:59144';
    const USDC_LINEA_ADDRESS = '0x176211869cA2b568f2A7D4EE941E073a821EE1ff';
    const WETH_LINEA_ADDRESS = '0xweth';
    const DELEGATION_CONTRACT = '0xdelegation';

    const delegationSettings = {
      networks: [
        {
          network: 'linea',
          chainId: '0xe708',
          environment: 'production',
          delegationContract: DELEGATION_CONTRACT,
          tokens: {
            usdc: {
              symbol: 'USDC',
              address: USDC_LINEA_ADDRESS,
              decimals: 6,
            },
          },
        },
      ],
    };

    const buildSupportedTokens = (
      provider: BaanxProvider,
      fundingAssets: CardFundingAsset[],
      settings: typeof delegationSettings | null,
    ) =>
      (
        provider as unknown as {
          buildSupportedTokens: (
            assets: CardFundingAsset[],
            settings: typeof delegationSettings | null,
          ) => CardFundingAsset[];
        }
      ).buildSupportedTokens(fundingAssets, settings);

    it('does not synthesize Inactive placeholders (handled by selectCardAvailableTokens)', () => {
      const provider = new BaanxProvider({ service: {} as BaanxService });
      const result = buildSupportedTokens(provider, [], delegationSettings);
      expect(result).toHaveLength(0);
    });

    it('preserves Active funding assets and does not duplicate them', () => {
      const activeAsset: CardFundingAsset = {
        symbol: 'USDC',
        name: 'USD Coin',
        address: USDC_LINEA_ADDRESS,
        walletAddress: '0xwalletA',
        decimals: 6,
        chainId: LINEA_CHAIN_ID,
        spendableBalance: '100',
        spendingCap: '1000',
        priority: 1,
        status: FundingAssetStatus.Active,
      };

      const provider = new BaanxProvider({ service: {} as BaanxService });
      const result = buildSupportedTokens(
        provider,
        [activeAsset],
        delegationSettings,
      );

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe(FundingAssetStatus.Active);
    });

    it('returns fundingAssets unchanged when delegationSettings is null', () => {
      const provider = new BaanxProvider({ service: {} as BaanxService });
      const asset: CardFundingAsset = {
        symbol: 'WETH',
        name: 'Wrapped Ether',
        address: WETH_LINEA_ADDRESS,
        walletAddress: '0xwalletA',
        decimals: 18,
        chainId: LINEA_CHAIN_ID,
        spendableBalance: '1',
        spendingCap: '10',
        priority: 1,
        status: FundingAssetStatus.Active,
      };

      const result = buildSupportedTokens(provider, [asset], null);

      expect(result).toHaveLength(1);
      expect(result[0]).toStrictEqual(asset);
    });

    it('returns empty array when delegationSettings has no networks and no fundingAssets', () => {
      const provider = new BaanxProvider({ service: {} as BaanxService });
      const result = buildSupportedTokens(provider, [], { networks: [] });
      expect(result).toHaveLength(0);
    });

    it('enriches existing assets with delegationContract from matching network', () => {
      const assetWithoutContract: CardFundingAsset = {
        symbol: 'USDC',
        name: 'USD Coin',
        address: USDC_LINEA_ADDRESS,
        walletAddress: '0xwalletA',
        decimals: 6,
        chainId: LINEA_CHAIN_ID,
        spendableBalance: '100',
        spendingCap: '1000',
        priority: 1,
        status: FundingAssetStatus.Active,
      };

      const provider = new BaanxProvider({ service: {} as BaanxService });
      const result = buildSupportedTokens(
        provider,
        [assetWithoutContract],
        delegationSettings,
      );

      const usdc = result.find((a) => a.walletAddress === '0xwalletA');
      expect(usdc?.delegationContract).toBe(DELEGATION_CONTRACT);
    });
  });

  describe('refreshTokens', () => {
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      refreshToken: 'rt',
      accessTokenExpiresAt: 1,
      refreshTokenExpiresAt: 2,
      location: 'international',
      providerUserId: 'baanx-user-1',
    };

    const buildProvider = (request: jest.Mock) =>
      new BaanxProvider({
        service: { request, apiKey: 'k' } as unknown as BaanxService,
      });

    it.each([400, 401, 403])(
      'maps a %i refresh rejection to InvalidCredentials',
      async (status) => {
        const request = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(status, '/v1/auth/oauth/token', 'invalid_grant'),
          );

        await expect(
          buildProvider(request).refreshTokens(tokens),
        ).rejects.toMatchObject({
          name: 'CardProviderError',
          code: CardProviderErrorCode.InvalidCredentials,
          statusCode: status,
        });
      },
    );

    it('maps a network failure to a transient error, not InvalidCredentials', async () => {
      const request = jest
        .fn()
        .mockRejectedValue(new CardApiError(0, '/v1/auth/oauth/token', ''));

      await expect(
        buildProvider(request).refreshTokens(tokens),
      ).rejects.toMatchObject({
        name: 'CardProviderError',
        code: CardProviderErrorCode.Network,
      });
    });

    it('maps a 500 to a transient ServerError', async () => {
      const request = jest
        .fn()
        .mockRejectedValue(new CardApiError(500, '/v1/auth/oauth/token', ''));

      await expect(
        buildProvider(request).refreshTokens(tokens),
      ).rejects.toMatchObject({
        name: 'CardProviderError',
        code: CardProviderErrorCode.ServerError,
      });
    });

    it('throws InvalidCredentials without a request when there is no refresh token', async () => {
      const request = jest.fn();

      await expect(
        buildProvider(request).refreshTokens({
          ...tokens,
          refreshToken: undefined,
        }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.InvalidCredentials,
        statusCode: 401,
      });
      expect(request).not.toHaveBeenCalled();
    });

    it('returns a mapped token set on success', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-06-01T12:00:00.000Z'));
      const request = jest.fn().mockResolvedValue({
        access_token: 'new-at',
        refresh_token: 'new-rt',
        expires_in: 60,
        refresh_token_expires_in: 120,
      });

      try {
        const result = await buildProvider(request).refreshTokens(tokens);

        expect(result).toMatchObject({
          accessToken: 'new-at',
          refreshToken: 'new-rt',
          location: 'international',
          providerUserId: 'baanx-user-1',
          accessTokenExpiresAt: Date.now() + 60_000,
          refreshTokenExpiresAt: Date.now() + 120_000,
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('getUserDetails', () => {
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      refreshToken: 'rt',
      accessTokenExpiresAt: 1,
      refreshTokenExpiresAt: 2,
      location: 'international',
    };

    it('returns the user profile from GET /v1/user', async () => {
      const user = {
        id: 'u1',
        email: 'migrating@example.com',
        phoneNumber: '7581572277',
        phoneCountryCode: '+44',
      };
      const get = jest.fn().mockResolvedValue(user);
      const provider = new BaanxProvider({
        service: { get, apiKey: 'k' } as unknown as BaanxService,
      });

      const result = await provider.getUserDetails(tokens);

      expect(result).toStrictEqual(user);
      expect(get).toHaveBeenCalledWith('/v1/user', tokens);
    });

    it('maps API failures to CardProviderError', async () => {
      const get = jest
        .fn()
        .mockRejectedValue(new CardApiError(401, '/v1/user', ''));
      const provider = new BaanxProvider({
        service: { get, apiKey: 'k' } as unknown as BaanxService,
      });

      await expect(provider.getUserDetails(tokens)).rejects.toMatchObject({
        name: 'CardProviderError',
        code: CardProviderErrorCode.InvalidCredentials,
        statusCode: 401,
      });
    });
  });

  describe('requestAccountClosure', () => {
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      refreshToken: 'rt',
      accessTokenExpiresAt: 1,
      refreshTokenExpiresAt: 2,
      location: 'international',
      providerUserId: 'baanx-user-1',
    };

    it('posts /v1/user/closure with providerUserId', async () => {
      const post = jest.fn().mockResolvedValue(undefined);
      const get = jest.fn();
      const provider = new BaanxProvider({
        service: { post, get, apiKey: 'k' } as unknown as BaanxService,
      });

      await provider.requestAccountClosure(tokens);

      expect(post).toHaveBeenCalledWith(
        '/v1/user/closure',
        { userId: 'baanx-user-1' },
        tokens,
      );
      expect(get).not.toHaveBeenCalled();
    });

    it('falls back to GET /v1/user when providerUserId is missing', async () => {
      const { providerUserId: _providerUserId, ...tokensWithoutUserId } =
        tokens;
      const post = jest.fn().mockResolvedValue(undefined);
      const get = jest.fn().mockResolvedValue({ id: 'from-profile' });
      const provider = new BaanxProvider({
        service: { post, get, apiKey: 'k' } as unknown as BaanxService,
      });

      await provider.requestAccountClosure(tokensWithoutUserId);

      expect(get).toHaveBeenCalledWith('/v1/user', tokensWithoutUserId);
      expect(post).toHaveBeenCalledWith(
        '/v1/user/closure',
        { userId: 'from-profile' },
        tokensWithoutUserId,
      );
    });

    it('resolves when closure was already requested (400)', async () => {
      const post = jest
        .fn()
        .mockRejectedValue(new CardApiError(400, '/v1/user/closure', ''));
      const provider = new BaanxProvider({
        service: { post, apiKey: 'k' } as unknown as BaanxService,
      });

      await expect(
        provider.requestAccountClosure(tokens),
      ).resolves.toBeUndefined();
    });

    it('throws a mapped error on a 500', async () => {
      const post = jest
        .fn()
        .mockRejectedValue(new CardApiError(500, '/v1/user/closure', ''));
      const provider = new BaanxProvider({
        service: { post, apiKey: 'k' } as unknown as BaanxService,
      });

      await expect(
        provider.requestAccountClosure(tokens),
      ).rejects.toMatchObject({
        name: 'CardProviderError',
        code: CardProviderErrorCode.ServerError,
        statusCode: 500,
      });
    });
  });

  describe('cashback and credit wallet APIs', () => {
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      refreshToken: 'rt',
      accessTokenExpiresAt: 1,
      refreshTokenExpiresAt: 2,
      location: 'international',
    };

    beforeEach(() => {
      jest.mocked(Logger.error).mockClear();
    });

    describe('getCashbackWallet', () => {
      it('returns the reward wallet from GET /v1/wallet/reward', async () => {
        const wallet = {
          id: 'w1',
          balance: '10',
          currency: 'musd',
          isWithdrawable: true,
          type: 'reward',
        };
        const get = jest.fn().mockResolvedValue(wallet);
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCashbackWallet(tokens)).resolves.toEqual(
          wallet,
        );
        expect(get).toHaveBeenCalledWith('/v1/wallet/reward', tokens);
      });

      it('logs and maps non-auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(new CardApiError(500, '/v1/wallet/reward', ''));
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCashbackWallet(tokens)).rejects.toMatchObject({
          name: 'CardProviderError',
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(new CardApiError(401, '/v1/wallet/reward', ''));
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCashbackWallet(tokens)).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });

    describe('getCashbackWithdrawEstimation', () => {
      it('returns estimation from GET withdraw-estimation', async () => {
        const estimation = {
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        };
        const get = jest.fn().mockResolvedValue(estimation);
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCashbackWithdrawEstimation(tokens),
        ).resolves.toEqual(estimation);
        expect(get).toHaveBeenCalledWith(
          '/v1/wallet/reward/withdraw-estimation',
          tokens,
        );
      });

      it('logs and maps non-auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(500, '/v1/wallet/reward/withdraw-estimation', ''),
          );
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCashbackWithdrawEstimation(tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(401, '/v1/wallet/reward/withdraw-estimation', ''),
          );
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCashbackWithdrawEstimation(tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });

    describe('withdrawCashback', () => {
      it('posts the withdraw request', async () => {
        const resp = { txHash: '0xabc' };
        const post = jest.fn().mockResolvedValue(resp);
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCashback({ amount: '5' }, tokens),
        ).resolves.toEqual(resp);
        expect(post).toHaveBeenCalledWith(
          '/v1/wallet/reward/withdraw',
          { amount: '5' },
          tokens,
        );
      });

      it('logs and maps non-auth failures', async () => {
        const post = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(500, '/v1/wallet/reward/withdraw', ''),
          );
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCashback({ amount: '5' }, tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const post = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(401, '/v1/wallet/reward/withdraw', ''),
          );
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCashback({ amount: '5' }, tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });

    describe('getCreditWallet', () => {
      it('returns the credit wallet from GET /v1/wallet/credit', async () => {
        const wallet = {
          id: 'w1',
          balance: '10',
          currency: 'usdc',
          isWithdrawable: true,
          type: 'credit',
        };
        const get = jest.fn().mockResolvedValue(wallet);
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCreditWallet(tokens)).resolves.toEqual(wallet);
        expect(get).toHaveBeenCalledWith('/v1/wallet/credit', tokens);
      });

      it('logs and maps non-auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(new CardApiError(500, '/v1/wallet/credit', ''));
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCreditWallet(tokens)).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(new CardApiError(401, '/v1/wallet/credit', ''));
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(provider.getCreditWallet(tokens)).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });

    describe('getCreditWithdrawEstimation', () => {
      it('returns estimation from GET credit withdraw-estimation', async () => {
        const estimation = {
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        };
        const get = jest.fn().mockResolvedValue(estimation);
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCreditWithdrawEstimation(tokens),
        ).resolves.toEqual(estimation);
        expect(get).toHaveBeenCalledWith(
          '/v1/wallet/credit/withdraw-estimation',
          tokens,
        );
      });

      it('logs and maps non-auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(500, '/v1/wallet/credit/withdraw-estimation', ''),
          );
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCreditWithdrawEstimation(tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const get = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(401, '/v1/wallet/credit/withdraw-estimation', ''),
          );
        const provider = new BaanxProvider({
          service: { get, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.getCreditWithdrawEstimation(tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });

    describe('withdrawCredit', () => {
      it('posts the credit withdraw request', async () => {
        const resp = { txHash: '0xcredit' };
        const post = jest.fn().mockResolvedValue(resp);
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCredit({ amount: '3' }, tokens),
        ).resolves.toEqual(resp);
        expect(post).toHaveBeenCalledWith(
          '/v1/wallet/credit/withdraw',
          { amount: '3' },
          tokens,
        );
      });

      it('logs and maps non-auth failures', async () => {
        const post = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(500, '/v1/wallet/credit/withdraw', ''),
          );
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCredit({ amount: '3' }, tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.ServerError,
        });
        expect(Logger.error).toHaveBeenCalled();
      });

      it('does not log auth failures', async () => {
        const post = jest
          .fn()
          .mockRejectedValue(
            new CardApiError(401, '/v1/wallet/credit/withdraw', ''),
          );
        const provider = new BaanxProvider({
          service: { post, apiKey: 'k' } as unknown as BaanxService,
        });

        await expect(
          provider.withdrawCredit({ amount: '3' }, tokens),
        ).rejects.toMatchObject({
          code: CardProviderErrorCode.InvalidCredentials,
        });
        expect(Logger.error).not.toHaveBeenCalled();
      });
    });
  });

  describe('getCardHomeData auth propagation', () => {
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      refreshToken: 'rt',
      accessTokenExpiresAt: 1,
      refreshTokenExpiresAt: 2,
      location: 'international',
    };

    const buildProvider = (get: jest.Mock) =>
      new BaanxProvider({
        service: { get, apiKey: 'k' } as unknown as BaanxService,
      });

    it('propagates a 401 from a sub-request as an auth token error', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.reject(new CardApiError(401, path, ''));
        }
        return Promise.resolve(null);
      });

      const promise = buildProvider(get).getCardHomeData('0xabc', tokens);

      await expect(promise).rejects.toMatchObject({
        code: CardProviderErrorCode.InvalidCredentials,
        statusCode: 401,
      });
      await expect(promise.catch((e) => isCardAuthTokenError(e))).resolves.toBe(
        true,
      );
    });

    it('does not treat a 403 sub-request as an auth error (degrades gracefully)', async () => {
      // 403 is a business-rule rejection, not a revoked token, so it is
      // swallowed like other transient failures rather than forcing re-auth.
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.reject(new CardApiError(403, path, ''));
        }
        return Promise.resolve(null);
      });

      const result = await buildProvider(get).getCardHomeData('0xabc', tokens);

      expect(result.account).toBeNull();
      expect(result.card).toBeNull();
      expect(isCardAuthTokenError(new CardApiError(403, '/v1/user', ''))).toBe(
        false,
      );
    });

    it('rejects on a 429 from a sub-request instead of degrading to null card', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/card/status') {
          return Promise.reject(new CardApiError(429, path, ''));
        }
        return Promise.resolve(null);
      });

      await expect(
        buildProvider(get).getCardHomeData('0xabc', tokens),
      ).rejects.toMatchObject({
        statusCode: 429,
      });
    });

    it('rejects on a 429 from getUserDetails instead of degrading to null user', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.reject(new CardApiError(429, path, ''));
        }
        return Promise.resolve(null);
      });

      await expect(
        buildProvider(get).getCardHomeData('0xabc', tokens),
      ).rejects.toMatchObject({
        statusCode: 429,
      });
    });

    it('degrades to a partial payload when a sub-request fails transiently', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.reject(new CardApiError(500, path, ''));
        }
        return Promise.resolve(null);
      });

      const result = await buildProvider(get).getCardHomeData('0xabc', tokens);

      expect(result.account).toBeNull();
      expect(result.card).toBeNull();
    });

    it('maps countryOfResidence from the user payload onto account status', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.resolve({
            verificationState: 'VERIFIED',
            firstName: 'Jane',
            countryOfResidence: 'gb',
          });
        }
        return Promise.resolve(null);
      });

      const result = await buildProvider(get).getCardHomeData('0xabc', tokens);

      expect(result.account).toMatchObject({
        countryOfResidence: 'GB',
        usState: null,
        verificationStatus: 'VERIFIED',
        holderName: 'Jane',
        createdAt: null,
      } satisfies Partial<CardAccountStatus>);
    });

    it('maps usState from the user payload onto account status', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/user') {
          return Promise.resolve({
            verificationState: 'VERIFIED',
            countryOfResidence: 'US',
            usState: 'ca',
            createdAt: '2025-01-15T00:00:00.000Z',
          });
        }
        return Promise.resolve(null);
      });

      const result = await buildProvider(get).getCardHomeData('0xabc', tokens);

      expect(result.account).toMatchObject({
        countryOfResidence: 'US',
        usState: 'CA',
        createdAt: '2025-01-15T00:00:00.000Z',
      } satisfies Partial<CardAccountStatus>);
    });

    it('propagates a 401 from the wallet details fetch', async () => {
      const get = jest.fn().mockImplementation((path: string) => {
        if (path === '/v1/delegation/chain/config') {
          return Promise.resolve({ networks: [] });
        }
        if (path === '/v1/wallet/external') {
          return Promise.reject(new CardApiError(401, path, ''));
        }
        return Promise.resolve(null);
      });

      await expect(
        buildProvider(get).getCardHomeData('0xabc', tokens),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.InvalidCredentials,
        statusCode: 401,
      });
    });
  });
});

describe('BaanxProvider — getCardDetails hasPin', () => {
  const buildProvider = (get: jest.Mock) =>
    new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

  const buildCardStatus = (overrides: Record<string, unknown> = {}) => ({
    id: 'card-1',
    status: CardStatus.ACTIVE,
    type: CardType.VIRTUAL,
    panLast4: '1234',
    holderName: 'Jane Doe',
    isFreezable: true,
    ...overrides,
  });

  it('sets hasPin false for international virtual cards', async () => {
    const get = jest.fn().mockResolvedValue(buildCardStatus());
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      accessTokenExpiresAt: FIXED_NOW + 3_600_000,
      location: 'international',
    };

    const card = await buildProvider(get).getCardDetails(tokens);

    expect(card.hasPin).toBe(false);
  });

  it('sets hasPin true for US virtual cards', async () => {
    const get = jest.fn().mockResolvedValue(buildCardStatus());
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      accessTokenExpiresAt: FIXED_NOW + 3_600_000,
      location: 'us',
    };

    const card = await buildProvider(get).getCardDetails(tokens);

    expect(card.hasPin).toBe(true);
  });

  it('sets hasPin true for international physical cards', async () => {
    const get = jest
      .fn()
      .mockResolvedValue(buildCardStatus({ type: CardType.PHYSICAL }));
    const tokens: CardAuthTokens = {
      accessToken: 'at',
      accessTokenExpiresAt: FIXED_NOW + 3_600_000,
      location: 'international',
    };

    const card = await buildProvider(get).getCardDetails(tokens);

    expect(card.hasPin).toBe(true);
  });
});

describe('BaanxProvider getCardDetailsView', () => {
  const internationalTokens: CardAuthTokens = {
    accessToken: 'at',
    accessTokenExpiresAt: FIXED_NOW + 3_600_000,
    location: 'international',
  };

  it('maps hostedPageUrl and imageUrl and keeps an international token off the US env', async () => {
    mockRequest.mockResolvedValue({
      data: {
        token: 'tok-1',
        imageUrl: 'https://cards.example/details-image?token=tok-1',
        hostedPageUrl: 'https://cards.example/card/details?token=tok-1',
      },
    });
    const provider = new BaanxProvider({ service: createService() });

    const result = await provider.getCardDetailsView(internationalTokens, {
      customCss: { cardBackgroundColor: '#000000' },
    });

    expect(result).toEqual({
      token: 'tok-1',
      imageUrl: 'https://cards.example/details-image?token=tok-1',
      hostedPageUrl: 'https://cards.example/card/details?token=tok-1',
    });
    expect(mockRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/v1/card/details/token',
        method: 'POST',
        data: { customCss: { cardBackgroundColor: '#000000' } },
        headers: expect.objectContaining({
          'x-us-env': 'false',
          Authorization: 'Bearer at',
        }),
      }),
    );
    const requestConfig = mockRequest.mock.calls[0][0] as { url: string };
    expect(requestConfig.url).toBe('/v1/card/details/token');
    expect(requestConfig.url).not.toContain('region=');
  });

  it('returns imageUrl without hostedPageUrl for a US token', async () => {
    mockRequest.mockResolvedValue({
      data: {
        token: 'tok-us',
        imageUrl: 'https://cards.example/details-image?token=tok-us',
      },
    });
    const provider = new BaanxProvider({ service: createService() });

    const result = await provider.getCardDetailsView(
      { ...internationalTokens, location: 'us' },
      {},
    );

    expect(result).toEqual({
      token: 'tok-us',
      imageUrl: 'https://cards.example/details-image?token=tok-us',
      hostedPageUrl: undefined,
    });
    expect(mockRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/v1/card/details/token',
        headers: expect.objectContaining({ 'x-us-env': 'true' }),
      }),
    );
  });
});

describe('BaanxProvider — listTransactions', () => {
  const tokens: CardAuthTokens = {
    accessToken: 'at',
    accessTokenExpiresAt: FIXED_NOW + 3_600_000,
    location: 'international',
  };

  const buildProvider = (get: jest.Mock) =>
    new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

  const buildRawTransaction = (overrides: Record<string, unknown> = {}) => ({
    id: 'tx-1',
    cardId: 'card-1',
    panLast4: '9189',
    transactionId: '1122334477422',
    dateTime: '2024-10-14T10:44:36.276Z',
    sign: 'DEBIT',
    merchantNameLocation: 'WWW.ALIEXPRESS.COM, LONDON',
    merchantType: 'OutOfWalletOnline',
    mcc: 5964,
    mccCategory: 'MISC',
    transactionCurrency: 'EUR',
    amountInTransactionCurrency: '0.79',
    feesInTransactionCurrency: '0',
    originalCurrency: 'USD',
    amountInOriginalCurrency: '0.85',
    billingConversionRate: '0.9294117647058824',
    status: 'CONFIRMED',
    declineReason: '',
    fundingSources: [
      {
        id: 'fs-1',
        address: '0x3a11a86cf218c448be519728cd3ac5c741fb3424',
        network: 'linea',
        txHash: '0xb92de09d893e8162b0861c0f7321f68df022',
        currency: 'usdc',
        amount: '0.104201',
        fees: '0',
        swapFee: '0.00208',
      },
    ],
    ...overrides,
  });

  it('maps a confirmed purchase with merchant, amounts, and funding sources', async () => {
    const get = jest.fn().mockResolvedValue([buildRawTransaction()]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: 'tx-1',
      providerId: 'baanx',
      timestamp: new Date('2024-10-14T10:44:36.276Z').getTime(),
      status: CardTransactionStatus.Completed,
      type: CardTransactionType.Purchase,
      isDebit: true,
      billingAmount: { value: '0.79', currency: 'EUR' },
      originalAmount: { value: '0.85', currency: 'USD' },
      conversionRate: '0.9294117647058824',
      merchant: {
        name: 'WWW.ALIEXPRESS.COM',
        city: 'LONDON',
        mcc: '5964',
        category: CardMerchantCategory.Misc,
      },
      description: 'WWW.ALIEXPRESS.COM, LONDON',
      reference: '1122334477422',
      cardLastFour: '9189',
      fundingSources: [
        {
          txHash: '0xb92de09d893e8162b0861c0f7321f68df022',
          walletAddress: '0x3a11a86cf218c448be519728cd3ac5c741fb3424',
          network: 'linea',
          chainId: 'eip155:59144',
          amount: '0.104201',
          currency: 'usdc',
          fees: '0',
          swapFee: '0.00208',
        },
      ],
    });
    // Empty declineReason and zero fee are dropped rather than mapped.
    expect(result.items[0].declineReason).toBeUndefined();
    expect(result.items[0].feeAmount).toBeUndefined();
  });

  it('maps a declined transaction to Failed with its decline reason', async () => {
    const get = jest.fn().mockResolvedValue([
      buildRawTransaction({
        status: 'DECLINED',
        declineReason: 'Insufficient funds',
        fundingSources: [],
      }),
    ]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0]).toMatchObject({
      status: CardTransactionStatus.Failed,
      declineReason: { message: 'Insufficient funds' },
      fundingSources: [],
    });
  });

  it('maps an unknown runtime status conservatively to Pending', async () => {
    const get = jest
      .fn()
      .mockResolvedValue([buildRawTransaction({ status: 'NEW_API_STATUS' })]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0].status).toBe(CardTransactionStatus.Pending);
  });

  it('maps CREDIT to a refund and REVERTED to Reversed', async () => {
    const get = jest
      .fn()
      .mockResolvedValue([
        buildRawTransaction({ sign: 'CREDIT', status: 'REVERTED' }),
      ]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0]).toMatchObject({
      type: CardTransactionType.Refund,
      status: CardTransactionStatus.Reversed,
      isDebit: false,
    });
  });

  it('maps ATM debits to withdrawals', async () => {
    const get = jest
      .fn()
      .mockResolvedValue([buildRawTransaction({ mccCategory: 'ATM' })]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0]).toMatchObject({
      type: CardTransactionType.Withdrawal,
      merchant: expect.objectContaining({
        category: CardMerchantCategory.Atm,
      }),
    });
  });

  it('omits merchant when the name field is absent', async () => {
    const get = jest
      .fn()
      .mockResolvedValue([
        buildRawTransaction({ merchantNameLocation: undefined }),
      ]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0].merchant).toBeUndefined();
  });

  it('keeps commas inside merchant names, splitting city on the last comma only', async () => {
    const get = jest.fn().mockResolvedValue([
      buildRawTransaction({
        merchantNameLocation: 'BEN, JERRY AND CO, NEW YORK',
      }),
    ]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0].merchant).toMatchObject({
      name: 'BEN, JERRY AND CO',
      city: 'NEW YORK',
    });
  });

  it('omits originalAmount when it matches the billing currency', async () => {
    const get = jest.fn().mockResolvedValue([
      buildRawTransaction({
        originalCurrency: 'EUR',
        amountInOriginalCurrency: '0.79',
      }),
    ]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items[0].originalAmount).toBeUndefined();
  });

  it('requests page 0 without filters by default', async () => {
    const get = jest.fn().mockResolvedValue([]);

    await buildProvider(get).listTransactions({}, tokens);

    expect(get).toHaveBeenCalledWith('/v1/card/transactions?page=0', tokens);
  });

  it('sends dateFrom/dateTo only as a pair (API rejects a lone bound)', async () => {
    const get = jest.fn().mockResolvedValue([]);
    const provider = buildProvider(get);

    await provider.listTransactions(
      {
        fromDate: new Date('2024-10-01T00:00:00Z').getTime(),
        toDate: new Date('2024-10-31T12:00:00Z').getTime(),
      },
      tokens,
    );
    await provider.listTransactions(
      { fromDate: new Date('2024-10-01T00:00:00Z').getTime() },
      tokens,
    );

    expect(get).toHaveBeenNthCalledWith(
      1,
      '/v1/card/transactions?page=0&dateFrom=2024-10-01&dateTo=2024-10-31',
      tokens,
    );
    expect(get).toHaveBeenNthCalledWith(
      2,
      '/v1/card/transactions?page=0',
      tokens,
    );
  });

  it('returns a nextCursor after a full page and requests page 1 with it', async () => {
    const fullPage = Array.from({ length: 20 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    const get = jest.fn().mockResolvedValue(fullPage);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({}, tokens);
    expect(firstPage.nextCursor).toBeDefined();

    await provider.listTransactions({ cursor: firstPage.nextCursor }, tokens);

    expect(get).toHaveBeenNthCalledWith(
      2,
      '/v1/card/transactions?page=1',
      tokens,
    );
  });

  it('keeps paginating after a page shorter than the requested limit', async () => {
    const shortPage = Array.from({ length: 10 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    const olderPage = Array.from({ length: 10 }, (_, i) =>
      buildRawTransaction({ id: `older-tx-${i}` }),
    );
    const get = jest
      .fn()
      .mockResolvedValueOnce(shortPage)
      .mockResolvedValueOnce(olderPage);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({ limit: 20 }, tokens);
    expect(firstPage.nextCursor).toBeDefined();

    const secondPage = await provider.listTransactions(
      { limit: 20, cursor: firstPage.nextCursor },
      tokens,
    );

    expect(secondPage.items.map(({ id }) => id)).toStrictEqual(
      olderPage.map(({ id }) => id),
    );
  });

  it('omits nextCursor once a page comes back empty', async () => {
    const get = jest.fn().mockResolvedValue([]);

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.nextCursor).toBeUndefined();
  });

  it('terminates when an out-of-range page wraps back to page 0', async () => {
    const fullPage = Array.from({ length: 20 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    // Baanx returns page 0 again for pages past the end.
    const get = jest.fn().mockResolvedValue(fullPage);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({}, tokens);
    const secondPage = await provider.listTransactions(
      { cursor: firstPage.nextCursor },
      tokens,
    );

    expect(secondPage.items).toHaveLength(0);
    expect(secondPage.nextCursor).toBeUndefined();
  });

  it('detects a wrapped page even when a newer transaction changes its first row', async () => {
    const firstPageRows = Array.from({ length: 20 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    const wrappedRows = [
      buildRawTransaction({ id: 'new-tx' }),
      ...firstPageRows.slice(0, 19),
    ];
    const get = jest
      .fn()
      .mockResolvedValueOnce(firstPageRows)
      .mockResolvedValueOnce(wrappedRows);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({}, tokens);
    const secondPage = await provider.listTransactions(
      { cursor: firstPage.nextCursor },
      tokens,
    );

    expect(secondPage).toStrictEqual({ items: [] });
  });

  it('does not treat a single shifted boundary row as page wraparound', async () => {
    const firstPageRows = Array.from({ length: 20 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    const secondPageRows = [
      buildRawTransaction({ id: 'tx-19' }),
      ...Array.from({ length: 19 }, (_, i) =>
        buildRawTransaction({ id: `older-tx-${i}` }),
      ),
    ];
    const get = jest
      .fn()
      .mockResolvedValueOnce(firstPageRows)
      .mockResolvedValueOnce(secondPageRows);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({}, tokens);
    const secondPage = await provider.listTransactions(
      { cursor: firstPage.nextCursor },
      tokens,
    );

    expect(secondPage.items).toHaveLength(20);
    expect(secondPage.items[0].id).toBe('tx-19');
    expect(secondPage.nextCursor).toBeDefined();
  });

  it('does not treat a half-page shift from new transactions as wraparound', async () => {
    const firstPageRows = Array.from({ length: 20 }, (_, i) =>
      buildRawTransaction({ id: `tx-${i}` }),
    );
    const secondPageRows = [
      ...firstPageRows.slice(10),
      ...Array.from({ length: 10 }, (_, i) =>
        buildRawTransaction({ id: `older-tx-${i}` }),
      ),
    ];
    const get = jest
      .fn()
      .mockResolvedValueOnce(firstPageRows)
      .mockResolvedValueOnce(secondPageRows);
    const provider = buildProvider(get);

    const firstPage = await provider.listTransactions({}, tokens);
    const secondPage = await provider.listTransactions(
      { cursor: firstPage.nextCursor },
      tokens,
    );

    expect(secondPage.items).toHaveLength(20);
    expect(secondPage.items.map(({ id }) => id)).toStrictEqual(
      secondPageRows.map(({ id }) => id),
    );
    expect(secondPage.nextCursor).toBeDefined();
  });

  it('rejects a cursor issued by a different provider', async () => {
    const get = jest.fn().mockResolvedValue([]);
    const foreignCursor = encodeCardCursor(CardProviderIds.Immersve, {
      pg: 7,
    });

    await expect(
      buildProvider(get).listTransactions({ cursor: foreignCursor }, tokens),
    ).rejects.toThrow('Invalid transaction pagination cursor');

    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    { pg: 1 },
    { pg: 0, i: ['tx-1'] },
    { pg: Number.MAX_SAFE_INTEGER + 1, i: ['tx-1'] },
  ])('rejects malformed cursor payload $pg', async (payload) => {
    const get = jest.fn().mockResolvedValue([]);
    const malformedCursor = encodeCardCursor(CardProviderIds.Baanx, payload);

    await expect(
      buildProvider(get).listTransactions({ cursor: malformedCursor }, tokens),
    ).rejects.toThrow('Invalid transaction pagination cursor');

    expect(get).not.toHaveBeenCalled();
  });

  it('returns an empty page for a non-array response body', async () => {
    const get = jest.fn().mockResolvedValue({ unexpected: true });

    const result = await buildProvider(get).listTransactions({}, tokens);

    expect(result.items).toHaveLength(0);
    expect(result.nextCursor).toBeUndefined();
  });

  it('maps a 401 to an auth token error', async () => {
    const get = jest
      .fn()
      .mockRejectedValue(new CardApiError(401, '/v1/card/transactions', ''));

    await expect(
      buildProvider(get).listTransactions({}, tokens),
    ).rejects.toMatchObject({
      name: 'CardProviderError',
      code: CardProviderErrorCode.InvalidCredentials,
      statusCode: 401,
    });
  });
});

describe('BaanxProvider push provisioning', () => {
  const tokens: CardAuthTokens = {
    accessToken: 'at',
    refreshToken: 'rt',
    accessTokenExpiresAt: 1,
    location: 'us',
  };

  const activeCard = {
    id: 'card-1',
    status: CardStatus.ACTIVE,
    type: CardType.VIRTUAL,
    panLast4: '1234',
    holderName: 'Jane Doe',
    isFreezable: true,
  };

  it('exposes Apple Pay and Google Pay', () => {
    const provider = new BaanxProvider({
      service: { apiKey: 'k' } as unknown as BaanxService,
    });

    expect(provider.capabilities.pushProvisioning).toEqual({
      applePay: true,
      googlePay: true,
    });
  });

  it('converts PassKit values to the Baanx hex wire format', async () => {
    const post = jest.fn().mockResolvedValue({
      encryptedPassData: 'enc',
      activationData: 'act',
      ephemeralPublicKey: 'epk',
    });
    const provider = new BaanxProvider({
      service: { post, apiKey: 'k' } as unknown as BaanxService,
    });

    await provider.createApplePayProvisioningRequest(
      {
        nonce: 'dGVzdC1ub25jZQ==',
        nonceSignature: 'dGVzdC1zaWduYXR1cmU=',
        certificates: ['bGVhZi1jZXJ0', 'aW50ZXJtZWRpYXRlLWNlcnQ='],
      },
      tokens,
    );

    expect(post).toHaveBeenCalledWith(
      '/v1/card/wallet/provision/apple',
      {
        leafCertificate: '6c6561662d63657274',
        intermediateCertificate: '696e7465726d6564696174652d63657274',
        nonce: '746573742d6e6f6e6365',
        nonceSignature: '746573742d7369676e6174757265',
      },
      tokens,
    );
  });

  it('rejects a certificate chain shorter than leaf and intermediate', async () => {
    const post = jest.fn();
    const provider = new BaanxProvider({
      service: { post, apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.createApplePayProvisioningRequest(
        {
          nonce: 'dGVzdC1ub25jZQ==',
          nonceSignature: 'dGVzdC1zaWduYXR1cmU=',
          certificates: ['bGVhZi1jZXJ0'],
        },
        tokens,
      ),
    ).rejects.toMatchObject({
      code: CardProviderErrorCode.InvalidRequest,
    });
    expect(post).not.toHaveBeenCalled();
  });

  it('fills wallet provisioning from an active card', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'José',
          lastName: "O'Brien",
          createdAt: '2025-11-10T00:00:00.000Z',
        });
      }
      if (path === '/v1/card/status') {
        return Promise.resolve(activeCard);
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', tokens);

    expect(data.account).not.toHaveProperty('provisioningEligible');
    expect(data.walletProvisioning).toEqual({
      eligible: true,
      cardholderName: 'Jose OBrien',
      lastFour: '1234',
      network: 'MASTERCARD',
      countryCode: 'US',
    });
  });

  it('keeps an active card eligible when the account predates 2025-11-10', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'Jane',
          createdAt: '2025-01-01T00:00:00.000Z',
        });
      }
      if (path === '/v1/card/status') {
        return Promise.resolve(activeCard);
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', tokens);

    expect(data.walletProvisioning).toEqual(
      expect.objectContaining({ eligible: true, countryCode: 'US' }),
    );
  });

  it('copies cardProvider onto the provisioning processor', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'Jane',
          cardProvider: 'galileo',
        });
      }
      if (path === '/v1/card/status') {
        return Promise.resolve(activeCard);
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', tokens);

    expect(data.walletProvisioning).toEqual(
      expect.objectContaining({ cardProcessor: 'galileo' }),
    );
  });

  it('uses the residence country when the account is outside the US', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'Jane',
          countryOfResidence: 'gb',
        });
      }
      if (path === '/v1/card/status') {
        return Promise.resolve(activeCard);
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', {
      ...tokens,
      location: 'international',
    });

    expect(data.walletProvisioning).toEqual(
      expect.objectContaining({ countryCode: 'GB' }),
    );
    expect(data.walletProvisioning).not.toHaveProperty('cardProcessor');
  });

  it('hides provisioning eligibility when the card is frozen', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'Jane',
        });
      }
      if (path === '/v1/card/status') {
        return Promise.resolve({ ...activeCard, status: CardStatus.FROZEN });
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', tokens);

    expect(data.walletProvisioning).toEqual(
      expect.objectContaining({ eligible: false }),
    );
  });

  it('returns null wallet provisioning when the user has no card', async () => {
    const get = jest.fn().mockImplementation((path: string) => {
      if (path === '/v1/user') {
        return Promise.resolve({
          verificationState: 'VERIFIED',
          firstName: 'Jane',
          createdAt: '2025-12-01T00:00:00.000Z',
        });
      }
      return Promise.resolve(null);
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const data = await provider.getCardHomeData('0xabc', tokens);

    expect(data.walletProvisioning).toBeNull();
  });
});

describe('BaanxProvider money account link', () => {
  const tokens: CardAuthTokens = {
    accessToken: 'at',
    refreshToken: 'rt',
    accessTokenExpiresAt: 1,
    location: 'international',
  };
  const delegationSettings = {
    count: 1,
    _links: { self: '/v1/delegation/settings' },
    networks: [
      {
        network: 'monad',
        environment: 'production',
        chainId: '143',
        delegationContract: '0x2222222222222222222222222222222222222222',
        tokens: {
          veda: {
            symbol: 'veda',
            address: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
            decimals: 6,
          },
        },
      },
    ],
  };

  it('prepareMoneyAccountLink returns the Veda token and a SIWE message', async () => {
    const get = jest.fn().mockResolvedValue({
      token: 'delegation-token',
      expiresAt: '2099-01-01T00:00:00.000Z',
      nonce: 'nonce-1',
    });
    const provider = new BaanxProvider({
      service: { get, apiKey: 'k' } as unknown as BaanxService,
    });

    const preparation = await provider.prepareMoneyAccountLink(
      {
        moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
        amountHuman: '1',
        delegationSettings,
      },
      tokens,
    );

    expect(preparation.tokenAddress).toBe(
      '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
    );
    expect(preparation.spender).toBe(
      '0x2222222222222222222222222222222222222222',
    );
    expect(preparation.context.signatureMessage).toContain('nonce-1');
    expect(preparation.context.delegationToken).toBe('delegation-token');
  });

  it('prepareMoneyAccountLink defers a dual approval until both tokens exist', async () => {
    const provider = new BaanxProvider({
      service: { get: jest.fn(), apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
          delegationSettings,
        },
        tokens,
      ),
    ).rejects.toThrow('Monad delegation is missing a vault token');
  });

  it('prepareMoneyAccountLink returns both tokens in one atomic batch', async () => {
    const provider = new BaanxProvider({
      service: { get: jest.fn(), apiKey: 'k' } as unknown as BaanxService,
    });
    const premium = '0x2222222222222222222222222222222222222222';

    const preparation = await provider.prepareMoneyAccountLink(
      {
        moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
        amountHuman: '1',
        approveBothVaults: true,
        fundedVault: 'premium',
        delegationSettings: {
          ...delegationSettings,
          networks: [
            {
              ...delegationSettings.networks[0],
              tokens: {
                ...delegationSettings.networks[0].tokens,
                pvmusd: { symbol: 'pvmusd', address: premium, decimals: 6 },
              },
            },
          ],
        },
      },
      tokens,
    );

    expect(preparation.approvalBatch).toBe('atomic');
    expect(preparation.tokenAddress).toBe(premium);
    expect(preparation.approvals).toEqual([
      expect.objectContaining({ vault: 'standard' }),
      expect.objectContaining({ vault: 'premium', tokenAddress: premium }),
    ]);
    expect(preparation.context.signatureMessage).toBeUndefined();
  });

  it('updateAssetPriority keeps both vault tokens together when the Money Account is selected', async () => {
    const put = jest.fn().mockResolvedValue(undefined);
    const provider = new BaanxProvider({
      service: { put, apiKey: 'k' } as unknown as BaanxService,
    });
    const asset = (
      externalId: number,
      symbol: string,
      priority: number,
      chainId = 'eip155:143',
    ) =>
      ({
        externalId,
        symbol,
        priority,
        chainId,
        walletAddress: '0xma',
      }) as CardFundingAsset;
    const premium = asset(4, 'PVMUSD', 2);

    await provider.updateAssetPriority(
      premium,
      [
        asset(1, 'USDC', 1, 'eip155:59144'),
        premium,
        asset(3, 'USDT', 3, 'eip155:59144'),
        asset(2, 'VEDA', 4),
      ],
      tokens,
    );

    expect(put).toHaveBeenCalledWith(
      '/v1/wallet/external/priority',
      {
        wallets: [
          { id: 4, priority: 1 },
          { id: 2, priority: 2 },
          { id: 1, priority: 3 },
          { id: 3, priority: 4 },
        ],
      },
      tokens,
    );
  });

  it('completeMoneyAccountLink posts veda then pvmusd with the same hash', async () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const put = jest.fn().mockResolvedValue(undefined);
    let challenge = 0;
    const get = jest.fn().mockImplementation(async (path: string) => {
      if (path.startsWith('/v1/delegation/token')) {
        challenge += 1;
        return {
          token: `delegation-${challenge}`,
          expiresAt: '2099-01-01T00:00:00.000Z',
          nonce: `nonce-${challenge}`,
        };
      }
      if (path === '/v1/wallet/external') {
        return [
          {
            address: '0x000000000000000000000000000000000000dEaD',
            currency: 'veda',
            balance: '0',
            allowance: '0',
            network: 'monad',
          },
          {
            address: '0x000000000000000000000000000000000000dEaD',
            currency: 'pvmusd',
            balance: '0',
            allowance: '0',
            network: 'monad',
          },
        ];
      }
      if (path === '/v1/wallet/external/priority') {
        return [
          {
            id: 2,
            address: '0x000000000000000000000000000000000000dEaD',
            currency: 'veda',
            network: 'monad',
            priority: 1,
          },
          {
            id: 4,
            address: '0x000000000000000000000000000000000000dEaD',
            currency: 'pvmusd',
            network: 'monad',
            priority: 2,
          },
        ];
      }
      return [];
    });
    const provider = new BaanxProvider({
      service: { get, post, put, apiKey: 'k' } as unknown as BaanxService,
    });
    const signMessage = jest.fn().mockResolvedValue('0xsig');
    const premium = '0x2222222222222222222222222222222222222222';
    const veda = delegationSettings.networks[0].tokens.veda.address;

    await provider.completeMoneyAccountLink(
      {
        moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
        amountHuman: '1',
        txHash: '0xshared',
        signMessage,
        confirmedApprovals: [
          { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
          { vault: 'standard', tokenAddress: veda, txHash: '0xshared' },
        ],
        context: {
          network: 'monad',
          currency: 'pvmusd',
          fundedVault: 'premium',
          approvalTokens: [
            { currency: 'veda', tokenAddress: veda, vault: 'standard' },
            { currency: 'pvmusd', tokenAddress: premium, vault: 'premium' },
          ],
        },
      },
      tokens,
    );

    const approvalPosts = post.mock.calls.filter(
      (call) => call[0] === '/v1/delegation/evm/post-approval',
    );
    expect(approvalPosts.map((call) => call[1].currency)).toEqual([
      'veda',
      'pvmusd',
    ]);
    expect(approvalPosts.every((call) => call[1].txHash === '0xshared')).toBe(
      true,
    );
    expect(signMessage).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledWith(
      '/v1/wallet/external/priority',
      {
        wallets: [
          { id: 2, priority: 2 },
          { id: 4, priority: 1 },
        ],
      },
      tokens,
    );
  });

  describe('completeMoneyAccountLink spending order', () => {
    const MONEY_ACCOUNT = '0x000000000000000000000000000000000000dEaD';
    const PREMIUM = '0x2222222222222222222222222222222222222222';
    const VEDA = delegationSettings.networks[0].tokens.veda.address;
    const listed = (id: number, currency: string, priority: number) => ({
      id,
      currency,
      priority,
      address: currency === 'usdc' ? '0xeoa' : MONEY_ACCOUNT,
      network: currency === 'usdc' ? 'linea' : 'monad',
    });

    const complete = async ({
      premiumReported,
      linkedCard,
    }: {
      premiumReported: boolean;
      linkedCard: boolean;
    }) => {
      let isPremiumListed = premiumReported;
      const post = jest.fn().mockImplementation(async () => {
        isPremiumListed = true;
      });
      const put = jest.fn().mockResolvedValue(undefined);
      const get = jest.fn().mockImplementation(async (path: string) => {
        if (path.startsWith('/v1/delegation/token')) {
          return { token: 'jwt', nonce: 'n', expiresAt: '2099-01-01' };
        }
        if (path === '/v1/wallet/external/priority') {
          return [
            listed(1, 'usdc', 1),
            listed(2, 'veda', 2),
            ...(isPremiumListed ? [listed(4, 'pvmusd', 3)] : []),
          ];
        }
        return ['veda', ...(isPremiumListed ? ['pvmusd'] : [])].map(
          (currency) => ({
            address: MONEY_ACCOUNT,
            currency,
            balance: '0',
            allowance: '100',
            network: 'monad',
          }),
        );
      });
      const provider = new BaanxProvider({
        service: { get, post, put, apiKey: 'k' } as unknown as BaanxService,
      });

      await provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: MONEY_ACCOUNT,
          amountHuman: '1',
          txHash: '0xpremium',
          signMessage: jest.fn().mockResolvedValue('0xsig'),
          confirmedApprovals: [
            { vault: 'standard', tokenAddress: VEDA, txHash: '' },
            {
              vault: 'premium',
              tokenAddress: PREMIUM,
              txHash: '0xpremium',
            },
          ],
          context: {
            network: 'monad',
            currency: 'pvmusd',
            fundedVault: 'premium',
            ...(linkedCard ? { linkedCard } : {}),
            approvalTokens: [
              { currency: 'veda', tokenAddress: VEDA, vault: 'standard' },
              { currency: 'pvmusd', tokenAddress: PREMIUM, vault: 'premium' },
            ],
          },
        },
        tokens,
      );
      return { post, wallets: put.mock.calls[0]?.[1]?.wallets };
    };

    it('reports only premium and puts it first on a card linked before Orange', async () => {
      const { post, wallets } = await complete({
        premiumReported: false,
        linkedCard: true,
      });

      expect(post.mock.calls.map((call) => call[1].currency)).toEqual([
        'pvmusd',
      ]);
      expect(wallets).toEqual([
        { id: 4, priority: 1 },
        { id: 2, priority: 2 },
        { id: 1, priority: 3 },
      ]);
    });

    it('keeps the member order of other assets when premium was already reported', async () => {
      const { post, wallets } = await complete({
        premiumReported: true,
        linkedCard: true,
      });

      expect(post).not.toHaveBeenCalled();
      expect(wallets).toEqual([
        { id: 1, priority: 1 },
        { id: 2, priority: 3 },
        { id: 4, priority: 2 },
      ]);
    });

    it('orders a premium token that a new link has just reported', async () => {
      const { wallets } = await complete({
        premiumReported: false,
        linkedCard: false,
      });

      expect(wallets).toEqual([
        { id: 1, priority: 1 },
        { id: 2, priority: 3 },
        { id: 4, priority: 2 },
      ]);
    });

    const premiumFirst = [
      { id: 4, priority: 1 },
      { id: 2, priority: 2 },
      { id: 1, priority: 3 },
    ];

    const openLinkedCard = (
      priorityPut?: jest.Mock,
      premiumFirstReorder?: {
        isPending(address: string): boolean;
        markPending(address: string): void;
        clearPending(address: string): void;
      },
      premiumAlreadyListed = false,
    ) => {
      let premiumListed = premiumAlreadyListed;
      let priorityWrites = 0;
      const put =
        priorityPut ??
        jest.fn().mockImplementation(async () => {
          priorityWrites += 1;
          if (priorityWrites === 1) {
            throw new Error('priority failed');
          }
        });
      const post = jest.fn().mockImplementation(async () => {
        premiumListed = true;
      });
      const get = jest.fn().mockImplementation(async (path: string) => {
        if (path.startsWith('/v1/delegation/token')) {
          return { token: 'jwt', nonce: 'n', expiresAt: '2099-01-01' };
        }
        if (path === '/v1/wallet/external/priority') {
          return [
            listed(1, 'usdc', 1),
            listed(2, 'veda', 2),
            ...(premiumListed ? [listed(4, 'pvmusd', 3)] : []),
          ];
        }
        return ['veda', ...(premiumListed ? ['pvmusd'] : [])].map(
          (currency) => ({
            address: MONEY_ACCOUNT,
            currency,
            balance: '0',
            allowance: '100',
            network: 'monad',
          }),
        );
      });
      const provider = new BaanxProvider({
        service: { get, post, put, apiKey: 'k' } as unknown as BaanxService,
        ...(premiumFirstReorder ? { premiumFirstReorder } : {}),
      });
      const run = async () =>
        provider.completeMoneyAccountLink(
          {
            moneyAccountAddress: MONEY_ACCOUNT,
            amountHuman: '1',
            txHash: '0xpremium',
            signMessage: jest.fn().mockResolvedValue('0xsig'),
            confirmedApprovals: [
              { vault: 'standard', tokenAddress: VEDA, txHash: '' },
              { vault: 'premium', tokenAddress: PREMIUM, txHash: '0xpremium' },
            ],
            context: {
              network: 'monad',
              currency: 'pvmusd',
              fundedVault: 'premium',
              linkedCard: true,
              approvalTokens: [
                { currency: 'veda', tokenAddress: VEDA, vault: 'standard' },
                {
                  currency: 'pvmusd',
                  tokenAddress: PREMIUM,
                  vault: 'premium',
                },
              ],
            },
          },
          tokens,
        );
      const priorityPuts = () =>
        put.mock.calls
          .filter((call) => call[0] === '/v1/wallet/external/priority')
          .map((call) => call[1].wallets);
      return { provider, run, priorityPuts };
    };

    it('puts premium first when a failed reorder is retried', async () => {
      const { run, priorityPuts } = openLinkedCard();

      await expect(run()).rejects.toThrow('priority failed');
      await run();

      expect(priorityPuts()).toEqual([premiumFirst, premiumFirst]);
    });

    const memberAssets = () => {
      const asset = (
        externalId: number,
        symbol: string,
        walletAddress: string,
      ): CardFundingAsset => ({
        externalId,
        symbol,
        name: symbol,
        address: '0x0',
        decimals: 6,
        spendableBalance: '0',
        spendingCap: '0',
        status: FundingAssetStatus.Active,
        priority: 1,
        walletAddress,
        chainId:
          walletAddress === MONEY_ACCOUNT ? 'eip155:143' : 'eip155:59144',
      });
      return {
        usdc: asset(1, 'USDC', '0xeoa'),
        standard: asset(2, 'VEDA', MONEY_ACCOUNT),
        premium: asset(4, 'PVMUSD', MONEY_ACCOUNT),
      };
    };
    const memberOrder = [
      { id: 1, priority: 1 },
      { id: 2, priority: 2 },
      { id: 4, priority: 3 },
    ];

    it('writes a member reorder after the premium-first write already in flight', async () => {
      let releaseFirst: () => void = () => undefined;
      let markHeld: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        markHeld = resolve;
      });
      let writes = 0;
      const put = jest.fn().mockImplementation(async () => {
        writes += 1;
        if (writes === 1) {
          markHeld();
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
      });
      const { provider, run, priorityPuts } = openLinkedCard(put);
      const { usdc, standard, premium } = memberAssets();
      const link = run();
      await held;
      const memberWrite = provider.updateAssetPriority(
        usdc,
        [standard, usdc, premium],
        tokens,
      );
      releaseFirst?.();
      await link;
      await memberWrite;

      expect(priorityPuts()).toEqual([premiumFirst, memberOrder]);
    });

    it('puts premium first after a restart while the reorder is still pending', async () => {
      const pending = new Set<string>();
      const store = {
        isPending: (address: string) => pending.has(address.toLowerCase()),
        markPending: (address: string) => {
          pending.add(address.toLowerCase());
        },
        clearPending: (address: string) => {
          pending.delete(address.toLowerCase());
        },
      };
      const first = openLinkedCard(undefined, store);
      await expect(first.run()).rejects.toThrow('priority failed');
      expect(store.isPending(MONEY_ACCOUNT)).toBe(true);

      const restarted = openLinkedCard(
        jest.fn().mockResolvedValue(undefined),
        store,
        true,
      );
      await restarted.run();

      expect(restarted.priorityPuts()).toEqual([premiumFirst]);
      expect(store.isPending(MONEY_ACCOUNT)).toBe(false);
    });
  });

  it('completeMoneyAccountLink posts the EVM approval', async () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const provider = new BaanxProvider({
      service: { post, apiKey: 'k' } as unknown as BaanxService,
    });

    await provider.completeMoneyAccountLink(
      {
        moneyAccountAddress: '0x000000000000000000000000000000000000dEaD',
        amountHuman: '1',
        txHash: '0xtx',
        sigHash: '0xsig',
        context: {
          signatureMessage: 'siwe',
          delegationToken: 'delegation-token',
          network: 'monad',
          currency: 'veda',
        },
      },
      tokens,
    );

    expect(post).toHaveBeenCalledWith(
      '/v1/delegation/evm/post-approval',
      expect.objectContaining({
        txHash: '0xtx',
        sigHash: '0xsig',
        sigMessage: 'siwe',
        token: 'delegation-token',
      }),
      tokens,
    );
  });

  const mine = '0x000000000000000000000000000000000000dEaD';
  const other = '0x0000000000000000000000000000000000000002';
  const premium = '0x2222222222222222222222222222222222222222';
  const veda = delegationSettings.networks[0].tokens.veda.address;
  const dualSettings = {
    ...delegationSettings,
    networks: [
      {
        ...delegationSettings.networks[0],
        tokens: {
          ...delegationSettings.networks[0].tokens,
          pvmusd: { symbol: 'pvmusd', address: premium, decimals: 6 },
        },
      },
    ],
  };
  const approvalTokens = [
    {
      currency: 'veda' as const,
      tokenAddress: veda,
      vault: 'standard' as const,
    },
    {
      currency: 'pvmusd' as const,
      tokenAddress: premium,
      vault: 'premium' as const,
    },
  ];
  const walletRow = (address: string, currency: string, allowance: string) => ({
    address,
    currency,
    balance: '0',
    allowance,
    network: 'monad',
  });
  const priorityRow = (
    id: number,
    address: string,
    currency: string,
    priority: number,
  ) => ({
    id,
    address,
    currency,
    network: 'monad',
    priority,
  });

  it('prepareMoneyAccountLink does not approve both vaults when an expected address is missing', async () => {
    const provider = new BaanxProvider({
      service: { get: jest.fn(), apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
          delegationSettings: dualSettings,
          expectedVaultTokens: { standard: veda },
        },
        tokens,
      ),
    ).rejects.toThrow('Vault token address is missing');
  });

  it('prepareMoneyAccountLink rejects a delegation chain that is not the vault chain', async () => {
    const provider = new BaanxProvider({
      service: { get: jest.fn(), apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.prepareMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          approveBothVaults: true,
          fundedVault: 'premium',
          delegationSettings: dualSettings,
          expectedVaultTokens: {
            standard: veda,
            premium,
            chainId: '0x1',
          },
        },
        tokens,
      ),
    ).rejects.toThrow('Monad delegation chain does not match the vault config');
  });

  it('registers a second Money Account that shares a currency with another account', async () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const put = jest.fn().mockResolvedValue(undefined);
    const get = jest.fn().mockImplementation(async (path: string) => {
      if (path.startsWith('/v1/delegation/token')) {
        return {
          token: 'delegation-token',
          expiresAt: '2099-01-01T00:00:00.000Z',
          nonce: 'nonce-1',
        };
      }
      if (path === '/v1/wallet/external') {
        return [walletRow(other, 'veda', '5'), walletRow(other, 'pvmusd', '5')];
      }
      if (path === '/v1/wallet/external/priority') {
        return [
          priorityRow(2, mine, 'veda', 1),
          priorityRow(4, mine, 'pvmusd', 2),
        ];
      }
      return [];
    });
    const provider = new BaanxProvider({
      service: { get, post, put, apiKey: 'k' } as unknown as BaanxService,
    });

    await provider.completeMoneyAccountLink(
      {
        moneyAccountAddress: mine,
        amountHuman: '1',
        txHash: '0xshared',
        signMessage: jest.fn().mockResolvedValue('0xsig'),
        confirmedApprovals: [
          { vault: 'standard', tokenAddress: veda, txHash: '0xshared' },
          { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
        ],
        context: {
          network: 'monad',
          currency: 'pvmusd',
          fundedVault: 'premium',
          approvalTokens,
        },
      },
      tokens,
    );

    const approvalPosts = post.mock.calls.filter(
      (call) => call[0] === '/v1/delegation/evm/post-approval',
    );
    expect(approvalPosts.map((call) => call[1].address)).toEqual([mine, mine]);
    expect(approvalPosts.map((call) => call[1].currency)).toEqual([
      'veda',
      'pvmusd',
    ]);
  });

  it('reads the spending order again after the approvals are reported', async () => {
    let reported = 0;
    const post = jest.fn().mockImplementation(async (path: string) => {
      if (path === '/v1/delegation/evm/post-approval') {
        reported += 1;
      }
    });
    const put = jest.fn().mockResolvedValue(undefined);
    const get = jest.fn().mockImplementation(async (path: string) => {
      if (path.startsWith('/v1/delegation/token')) {
        return {
          token: 'delegation-token',
          expiresAt: '2099-01-01T00:00:00.000Z',
          nonce: 'nonce-1',
        };
      }
      if (path === '/v1/wallet/external') {
        return [walletRow(mine, 'veda', '0'), walletRow(mine, 'pvmusd', '0')];
      }
      if (path === '/v1/wallet/external/priority') {
        if (reported < 2) {
          return [];
        }
        return [
          priorityRow(2, mine, 'veda', 1),
          priorityRow(4, mine, 'pvmusd', 2),
        ];
      }
      return [];
    });
    const provider = new BaanxProvider({
      service: { get, post, put, apiKey: 'k' } as unknown as BaanxService,
    });

    await provider.completeMoneyAccountLink(
      {
        moneyAccountAddress: mine,
        amountHuman: '1',
        txHash: '0xshared',
        signMessage: jest.fn().mockResolvedValue('0xsig'),
        confirmedApprovals: [
          { vault: 'standard', tokenAddress: veda, txHash: '0xshared' },
          { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
        ],
        context: {
          fundedVault: 'premium',
          approvalTokens,
        },
      },
      tokens,
    );

    expect(put).toHaveBeenCalledWith(
      '/v1/wallet/external/priority',
      {
        wallets: [
          { id: 2, priority: 2 },
          { id: 4, priority: 1 },
        ],
      },
      tokens,
    );
  });

  it('fails when a vault approval was not confirmed', async () => {
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockImplementation(async (path: string) => {
          if (path === '/v1/wallet/external') {
            return [
              walletRow(mine, 'veda', '0'),
              walletRow(mine, 'pvmusd', '0'),
            ];
          }
          return [];
        }),
        post: jest.fn(),
        put: jest.fn(),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await expect(
      provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          txHash: '0xshared',
          signMessage: jest.fn().mockResolvedValue('0xsig'),
          confirmedApprovals: [],
          context: { fundedVault: 'premium', approvalTokens },
        },
        tokens,
      ),
    ).rejects.toThrow('Money Account approval proof is unavailable');
  });

  it('approves only premium for a card linked before Orange', async () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockImplementation(async (path: string) => {
          if (path.startsWith('/v1/delegation/token')) {
            return {
              token: 'delegation-token',
              expiresAt: '2099-01-01T00:00:00.000Z',
              nonce: 'nonce-1',
            };
          }
          if (path === '/v1/wallet/external') {
            return [
              walletRow(mine, 'veda', '0'),
              walletRow(mine, 'pvmusd', '0'),
            ];
          }
          if (path === '/v1/wallet/external/priority') {
            return [
              priorityRow(2, mine, 'veda', 2),
              priorityRow(4, mine, 'pvmusd', 1),
            ];
          }
          return [];
        }),
        post,
        put: jest.fn().mockResolvedValue(undefined),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await provider.completeMoneyAccountLink(
      {
        moneyAccountAddress: mine,
        amountHuman: '1',
        txHash: '0xshared',
        signMessage: jest.fn().mockResolvedValue('0xsig'),
        confirmedApprovals: [
          { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
        ],
        context: {
          fundedVault: 'premium',
          linkedCard: true,
          approvalTokens,
        },
      },
      tokens,
    );

    const approvalPosts = post.mock.calls.filter(
      (call) => call[0] === '/v1/delegation/evm/post-approval',
    );
    expect(approvalPosts.map((call) => call[1].currency)).toEqual(['pvmusd']);
  });

  it('fails a pre-Orange link when the premium approval is missing', async () => {
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockResolvedValue([]),
        post: jest.fn(),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await expect(
      provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          txHash: '',
          signMessage: jest.fn().mockResolvedValue('0xsig'),
          confirmedApprovals: [],
          context: { linkedCard: true, approvalTokens },
        },
        tokens,
      ),
    ).rejects.toThrow('Money Account approval proof is unavailable');
  });

  it('fails when the delegation signature is empty', async () => {
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockImplementation(async (path: string) => {
          if (path.startsWith('/v1/delegation/token')) {
            return {
              token: 'delegation-token',
              expiresAt: '2099-01-01T00:00:00.000Z',
              nonce: 'nonce-1',
            };
          }
          if (path === '/v1/wallet/external/priority') {
            return [
              priorityRow(2, mine, 'veda', 2),
              priorityRow(4, mine, 'pvmusd', 1),
            ];
          }
          return [walletRow(mine, 'veda', '0'), walletRow(mine, 'pvmusd', '0')];
        }),
        post: jest.fn(),
        put: jest.fn(),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await expect(
      provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          txHash: '0xshared',
          signMessage: jest.fn().mockResolvedValue(''),
          confirmedApprovals: [
            { vault: 'standard', tokenAddress: veda, txHash: '0xshared' },
            { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
          ],
          context: { fundedVault: 'premium', approvalTokens },
        },
        tokens,
      ),
    ).rejects.toThrow('Delegation signature was empty');
  });

  it('fails when the link has no delegation signer', async () => {
    const provider = new BaanxProvider({
      service: { get: jest.fn(), apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          txHash: '0xshared',
          context: { approvalTokens },
        },
        tokens,
      ),
    ).rejects.toThrow('missing the delegation signature');
  });

  it('fails when the spending order still cannot be read after reporting', async () => {
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockImplementation(async (path: string) => {
          if (path.startsWith('/v1/delegation/token')) {
            return {
              token: 'delegation-token',
              expiresAt: '2099-01-01T00:00:00.000Z',
              nonce: 'nonce-1',
            };
          }
          if (path === '/v1/wallet/external/priority') {
            return [priorityRow(2, mine, 'veda', 1)];
          }
          return [walletRow(mine, 'veda', '0'), walletRow(mine, 'pvmusd', '0')];
        }),
        post: jest.fn().mockResolvedValue(undefined),
        put: jest.fn(),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await expect(
      provider.completeMoneyAccountLink(
        {
          moneyAccountAddress: mine,
          amountHuman: '1',
          txHash: '0xshared',
          signMessage: jest.fn().mockResolvedValue('0xsig'),
          confirmedApprovals: [
            { vault: 'standard', tokenAddress: veda, txHash: '0xshared' },
            { vault: 'premium', tokenAddress: premium, txHash: '0xshared' },
          ],
          context: { fundedVault: 'premium', approvalTokens },
        },
        tokens,
      ),
    ).rejects.toThrow('Money Account spending priority is unavailable');
  });

  it('lists allowances for the asked account only', async () => {
    const provider = new BaanxProvider({
      service: {
        get: jest.fn().mockImplementation(async (path: string) => {
          if (path === '/v1/wallet/external') {
            return [
              walletRow(other, 'veda', '9'),
              walletRow(mine, 'pvmusd', '0'),
            ];
          }
          return [];
        }),
        apiKey: 'k',
      } as unknown as BaanxService,
    });

    await expect(
      provider.listedMoneyAccountAllowances(mine, tokens),
    ).resolves.toEqual([{ currency: 'pvmusd', allowance: '0' }]);
  });

  it('fails an allowance read when the chain has no RPC', async () => {
    const provider = new BaanxProvider({
      service: { apiKey: 'k' } as unknown as BaanxService,
    });

    await expect(
      provider.readMoneyAccountApprovalAllowances(mine, [
        {
          vault: 'standard',
          tokenAddress: veda,
          spender: '0x2222222222222222222222222222222222222222',
          decimals: 6,
          caipChainId: 'eip155:999999',
        },
      ]),
    ).rejects.toThrow('allowance read is unavailable');
  });
});
