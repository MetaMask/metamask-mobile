import { Messenger } from '@metamask/messenger';
import type { Json } from '@metamask/type-utils';
import { CardController, defaultCardControllerState } from './CardController';
import type { CardService } from './services/CardService';
import { CardApiError } from './services/BaanxService';
import {
  type CardControllerActions,
  type CardControllerEvents,
  type CardControllerMessenger,
} from './types';
import {
  CardLinkageInProgressError,
  CardRedeemWithdrawalInProgressError,
  CardProviderError,
  CardProviderErrorCode,
  CardProviderIds,
  CardStatus,
  CardType,
  FundingAssetStatus,
  type ICardProvider,
  emptyCardHomeData,
  type CardAuthSession,
  type CardAuthTokens,
  type CardHomeData,
  type CardFundingAsset,
} from './provider-types';
import { CardTokenStore } from './CardTokenStore';
import { CardOnboardingStore } from './CardOnboardingStore';
import ReduxService from '../../../redux';
import { resetCardState } from '../../../redux/slices/card';
import { ImmersveProvider } from './providers/ImmersveProvider';
import {
  annotateTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import type { ImmersveService } from './services/ImmersveService';
import type { ImmersveProviderConfig } from './services/immersve-config';
import Logger from '../../../../util/Logger';
import { toTokenMinimalUnit } from '../../../../util/number/bigint';
import { encodeErc20ApproveCalldata } from './utils/encodeErc20ApproveCalldata';
import { ethers } from 'ethers';

jest.mock('./CardTokenStore');
jest.mock('./CardOnboardingStore');
jest.mock('../../../../util/Logger');
// Only the sink is mocked, so the real `AnalyticsEventBuilder` still runs.
const mockTrackAnalyticsEvent = jest.fn();
jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]) => mockTrackAnalyticsEvent(...args),
  },
}));
jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  trace: jest.fn((_request, fn) => fn(undefined)),
  annotateTrace: jest.fn(),
}));
jest.mock('../../../../util/remoteFeatureFlag', () => ({
  // Mirrors the real contract: `undefined` means "this flag has no opinion", so
  // callers fall through to their own default. Returning `false` here instead
  // would silently veto every fallback chain built on top of it.
  validatedVersionGatedFeatureFlag: (flag?: { enabled?: boolean }) =>
    flag && typeof flag === 'object' && 'enabled' in flag
      ? (flag.enabled ?? false)
      : undefined,
}));
jest.mock('../../../redux/slices/card', () => ({
  resetCardState: jest.fn(() => ({ type: 'card/resetCardState' })),
}));

const mockGasFeesSponsoredMap: Record<string, boolean> = { '0x8f': true };
jest.mock('../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      dispatch: jest.fn(),
      getState: () => ({
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                gasFeesSponsoredNetwork: mockGasFeesSponsoredMap,
              },
            },
          },
        },
      }),
    },
  },
}));

jest.mock(
  '../../../../selectors/featureFlagController/gasFeesSponsored',
  () => ({
    getGasFeesSponsoredNetworkEnabled: () => (chainId: string) =>
      Boolean(mockGasFeesSponsoredMap[chainId]),
  }),
);

const mockTokenStore = CardTokenStore as jest.Mocked<typeof CardTokenStore>;
const mockOnboardingStore = CardOnboardingStore as jest.Mocked<
  typeof CardOnboardingStore
>;
const mockDispatch = ReduxService.store.dispatch as jest.Mock;
const mockTrace = jest.mocked(trace);
const mockAnnotateTrace = jest.mocked(annotateTrace);

/** Drain the event loop until `predicate` is true (or throw).
 * Uses `setImmediate` so each iteration yields a macrotask — a fixed
 * N×`Promise.resolve()` microtask barrier under-drains under load. */
async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 1000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('waitForCondition predicate never became true');
    }
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

const hostOptions = {
  sha256: async () => new Uint8Array(32),
  isBasicFunctionalityEnabled: () => true,
};

function buildMessenger() {
  return new Messenger<
    'CardController',
    CardControllerActions,
    CardControllerEvents
  >({ namespace: 'CardController' });
}

function buildMockMessenger(
  overrides: Partial<CardControllerMessenger> = {},
): jest.Mocked<CardControllerMessenger> {
  return {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    call: jest.fn(),
    publish: jest.fn(),
    registerActionHandler: jest.fn(),
    unregisterActionHandler: jest.fn(),
    clearEventSubscriptions: jest.fn(),
    registerInitialEventPayload: jest.fn(),
    ...overrides,
  } as unknown as jest.Mocked<CardControllerMessenger>;
}

function buildMockCardService(
  overrides: Partial<
    Pick<CardService, 'getSupportedRegions' | 'getOrangeAdmission'>
  > = {},
): CardService {
  return {
    getSupportedRegions: jest.fn(),
    ...overrides,
  } as unknown as CardService;
}

function buildMockProvider(
  overrides: Partial<ICardProvider> = {},
): jest.Mocked<ICardProvider> {
  return {
    id: 'baanx',
    capabilities: {} as ICardProvider['capabilities'],
    initiateAuth: jest.fn(),
    submitCredentials: jest.fn(),
    executeStepAction: jest.fn(),
    refreshTokens: jest.fn(),
    validateTokens: jest.fn(),
    logout: jest.fn(),
    getCardHomeData: jest.fn(),
    getCardDetails: jest.fn(),
    freezeCard: jest.fn(),
    unfreezeCard: jest.fn(),
    updateAssetPriority: jest.fn(),
    ...overrides,
  } as jest.Mocked<ICardProvider>;
}

function buildController(
  provider: ICardProvider,
  stateOverrides: Partial<typeof defaultCardControllerState> = {},
  cardService: CardService = buildMockCardService(),
) {
  return new CardController({
    ...hostOptions,
    messenger: buildMessenger(),
    providers: { baanx: provider },
    cardService,
    state: {
      activeProviderId: 'baanx',
      ...stateOverrides,
    },
  });
}

function buildMessengerWithEvmAccount(address = '0xabc') {
  const messenger = buildMockMessenger();
  (messenger.call as jest.Mock).mockImplementation((action: string) => {
    if (action === 'AccountsController:getState') {
      return {
        internalAccounts: {
          accounts: {
            'id-1': { address, type: 'eip155:eoa', scopes: ['eip155:0'] },
          },
          selectedAccount: 'id-1',
        },
      };
    }
    if (action === 'RemoteFeatureFlagController:getState') {
      return { remoteFeatureFlags: {} };
    }
    return undefined;
  });
  return messenger;
}

function buildControllerWithMockMessenger(
  provider: ICardProvider,
  stateOverrides: Partial<typeof defaultCardControllerState> = {},
  evmAddress = '0xabc',
  cardService: CardService = buildMockCardService(),
) {
  const messenger = buildMessengerWithEvmAccount(evmAddress);
  const controller = new CardController({
    ...hostOptions,
    messenger,
    providers: { baanx: provider },
    cardService,
    state: { activeProviderId: 'baanx', ...stateOverrides },
  });
  return { controller, messenger };
}

const mockCard = {
  id: 'card-1',
  status: CardStatus.ACTIVE,
  type: CardType.VIRTUAL,
  lastFour: '1234',
};

const mockAsset: CardFundingAsset = {
  address: '0xusdctoken',
  name: 'USD Coin',
  symbol: 'USDC',
  decimals: 6,
  walletAddress: '0xwallet1',
  chainId: 'eip155:59144' as `eip155:${number}`,
  spendableBalance: '100',
  spendingCap: '100',
  priority: 1,
  status: FundingAssetStatus.Active,
};

const mockCardHomeData: CardHomeData = {
  primaryFundingAsset: mockAsset,
  fundingAssets: [mockAsset],
  availableFundingAssets: [],
  card: mockCard,
  account: null,
  walletProvisioning: null,
  alerts: [],
  actions: [],
  delegationSettings: null,
};

const mockSession: CardAuthSession = {
  id: 'session-1',
  currentStep: { type: 'email_password' },
  _metadata: {
    initiateToken: 'tok',
    location: 'international',
    state: 's',
    codeVerifier: 'cv',
  },
};

const FIXED_NOW = new Date('2024-06-01T12:00:00.000Z').getTime();

const mockTokenSet: CardAuthTokens = {
  accessToken: 'at',
  refreshToken: 'rt',
  accessTokenExpiresAt: FIXED_NOW + 3_600_000,
  refreshTokenExpiresAt: FIXED_NOW + 86_400_000,
  location: 'international',
  providerUserId: 'baanx-user-1',
};

const mockUnauthorizedError = new CardProviderError(
  CardProviderErrorCode.InvalidCredentials,
  'Authentication failed',
  401,
);

const mockRefreshRejectedError = new CardProviderError(
  CardProviderErrorCode.InvalidCredentials,
  'Refresh token rejected',
  401,
);

describe('CardController', () => {
  it('initializes with default state when no state is provided', () => {
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: {},
    });

    expect(controller.state).toStrictEqual(defaultCardControllerState);
    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
  });

  it('initializes with provided state merged over defaults', () => {
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: {},
      state: {
        selectedCountry: 'US',
        activeProviderId: 'baanx',
        isAuthenticated: true,
      },
    });

    expect(controller.state).toStrictEqual({
      selectedCountry: 'US',
      activeProviderId: 'baanx',
      isAuthenticated: true,
      providerUserId: null,
      lastUnauthenticatedReason: null,
      providerData: {},
      cardHomeData: null,
      cardHomeDataAddress: null,
      cardHomeDataStatus: 'idle',
      cardHomeDataError: null,
      cardHomeDataFetchedThisSession: false,
      moneyAccountCardLinkInProgress: false,
      redeemWithdrawal: null,
      cashbackClaim: null,
      signInLink: null,
      accountLookupCache: {},
      cardLinks: null,
      cardLinksFetchedAt: null,
      cardLinkApiBlocked: false,
    });
  });

  it('preserves default values for fields not in partial state', () => {
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: {},
      state: {
        selectedCountry: 'GB',
      },
    });

    expect(controller.state.selectedCountry).toBe('GB');
    expect(controller.state.activeProviderId).toBe('baanx');
    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.providerData).toStrictEqual({});
  });

  it('initializes with full persisted state including providerData', () => {
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: {},
      state: {
        selectedCountry: 'US',
        activeProviderId: 'baanx',
        isAuthenticated: true,
        providerData: {
          baanx: { location: 'us' },
        },
      },
    });

    expect(controller.state.providerData).toStrictEqual({
      baanx: { location: 'us' },
    });
  });
});

describe('CardController — setSelectedCountry', () => {
  function build(flags: Record<string, unknown>) {
    const messenger = buildMockMessenger();
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: flags };
      }
      if (action === 'AccountsController:getState') {
        return { internalAccounts: { accounts: {}, selectedAccount: '' } };
      }
      return undefined;
    });
    return new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: {
        baanx: buildMockProvider({ id: 'baanx' }),
        immersve: buildMockProvider({ id: 'immersve' }),
      },
      state: { activeProviderId: 'baanx' },
    });
  }

  it('routes an enabled Immersve country to the immersve provider', () => {
    const controller = build({
      cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
      cardImmersveCountries: ['GB'],
    });

    controller.setSelectedCountry('GB');

    expect(controller.state.selectedCountry).toBe('GB');
    expect(controller.state.activeProviderId).toBe('immersve');
  });

  it('keeps the default provider when the kill-switch is off', () => {
    const controller = build({
      cardImmersve: { enabled: false, minimumVersion: '0.0.0' },
      cardImmersveCountries: ['GB'],
    });

    controller.setSelectedCountry('GB');

    expect(controller.state.selectedCountry).toBe('GB');
    expect(controller.state.activeProviderId).toBe('baanx');
  });

  it('keeps the default provider for a non-Immersve country', () => {
    const controller = build({
      cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
      cardImmersveCountries: ['GB'],
    });

    controller.setSelectedCountry('FR');

    expect(controller.state.activeProviderId).toBe('baanx');
  });
});

describe('CardController — auth methods', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('initiateAuth', () => {
    it('delegates to the active provider and stores the session internally', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      const controller = buildController(provider);

      await controller.initiateAuth('US');

      expect(provider.initiateAuth).toHaveBeenCalledWith('US', {});
      expect(controller.getCurrentAuthStep()).toStrictEqual(
        mockSession.currentStep,
      );
    });

    it('throws CardProviderError when there is no active provider', async () => {
      const controller = new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger: buildMessenger(),
        providers: {},
        state: { activeProviderId: null },
      });

      await expect(controller.initiateAuth('US')).rejects.toBeInstanceOf(
        CardProviderError,
      );
    });
  });

  describe('submitCredentials', () => {
    it('throws when no session has been initiated', async () => {
      const provider = buildMockProvider();
      const controller = buildController(provider);

      await expect(
        controller.submitCredentials({
          type: 'email_password',
          email: 'a@b.com',
          password: 'pass',
        }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Unknown });
    });

    it('stores tokens, sets isAuthenticated and providerData on done:true', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });
      mockTokenStore.set.mockResolvedValue(true);
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      const result = await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(mockTokenStore.set).toHaveBeenCalledWith('baanx', mockTokenSet);
      expect(controller.state.isAuthenticated).toBe(true);
      expect(controller.state.providerUserId).toBe('baanx-user-1');
      expect(controller.state.providerData.baanx).toStrictEqual({
        location: 'international',
      });
      expect(result.done).toBe(true);
    });

    it('tags the stored session with the profile it was signed in under', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });
      mockTokenStore.set.mockResolvedValue(true);
      const { controller, messenger } =
        buildControllerWithMockMessenger(provider);
      const base = (messenger.call as jest.Mock).getMockImplementation();
      const bearer = `e30.${Buffer.from(JSON.stringify({ sub: 'profile-1' })).toString('base64url')}.sig`;
      (messenger.call as jest.Mock).mockImplementation(
        (action: string, ...args: unknown[]) =>
          action === 'AuthenticationController:getBearerToken'
            ? Promise.resolve(bearer)
            : base?.(action, ...args),
      );

      await controller.initiateAuth('US');
      await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(mockTokenStore.set).toHaveBeenCalledWith('baanx', {
        ...mockTokenSet,
        profileId: 'profile-1',
      });
    });

    it('clears restored card home data on connect so a persisted card cannot survive it', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });
      mockTokenStore.set.mockResolvedValue(true);
      const controller = buildController(provider, {
        cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
        cardHomeDataStatus: 'success',
      });

      await controller.initiateAuth('US');
      await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(controller.state.isAuthenticated).toBe(true);
      // Cleared before the post-connect refetch, so the restored card is never
      // shown against the newly connected account.
      expect(controller.state.cardHomeData).not.toStrictEqual(mockCardHomeData);
    });

    it('replaces the empty logged-out snapshot after successful auth', async () => {
      const authenticatedAsset = { ...mockAsset, symbol: 'AUTH' };
      const authenticatedHomeData = {
        ...mockCardHomeData,
        primaryFundingAsset: authenticatedAsset,
        fundingAssets: [authenticatedAsset],
      };

      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });
      provider.validateTokens.mockReturnValue('valid');
      provider.getCardHomeData.mockResolvedValue(authenticatedHomeData);
      mockTokenStore.get
        .mockResolvedValueOnce(null)
        .mockResolvedValue(mockTokenSet);
      mockTokenStore.set.mockResolvedValue(true);

      const { controller } = buildControllerWithMockMessenger(provider);
      await controller.fetchCardHomeData();
      expect(controller.state.cardHomeData).toStrictEqual(
        emptyCardHomeData() as unknown as Record<string, Json>,
      );
      expect(provider.getCardHomeData).not.toHaveBeenCalled();

      await controller.initiateAuth('US');
      await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });
      await waitForCondition(
        () =>
          (controller.state.cardHomeData as CardHomeData | null)
            ?.primaryFundingAsset?.symbol === 'AUTH',
      );

      expect(controller.state.cardHomeData).toStrictEqual(
        authenticatedHomeData,
      );
    });

    it('still sets isAuthenticated when token store write fails', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });
      mockTokenStore.set.mockResolvedValue(false);
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(controller.state.isAuthenticated).toBe(true);
    });

    it('updates currentSession step when OTP step is required', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: false,
        nextStep: { type: 'otp', destination: '+1555****90' },
      });
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      const result = await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(controller.state.isAuthenticated).toBe(false);
      expect(result.done).toBe(false);
      expect(controller.getCurrentAuthStep()).toStrictEqual({
        type: 'otp',
        destination: '+1555****90',
      });
    });

    it('clears session when onboarding is required', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      provider.submitCredentials.mockResolvedValue({
        done: false,
        onboardingRequired: { sessionId: 'ob-session', phase: 'kyc' },
      });
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      const result = await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(controller.state.isAuthenticated).toBe(false);
      expect(result.onboardingRequired?.phase).toBe('kyc');
      expect(controller.getCurrentAuthStep()).toBeNull();
    });
  });

  describe('executeStepAction', () => {
    it('throws when no session has been initiated', async () => {
      const provider = buildMockProvider();
      const controller = buildController(provider);

      await expect(controller.executeStepAction()).rejects.toMatchObject({
        code: CardProviderErrorCode.Unknown,
      });
    });

    it('delegates to the provider with the current session', async () => {
      const provider = buildMockProvider();
      provider.initiateAuth.mockResolvedValue(mockSession);
      (provider.executeStepAction as jest.Mock).mockResolvedValue(undefined);
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      await controller.executeStepAction();

      expect(provider.executeStepAction).toHaveBeenCalledWith(mockSession);
    });

    it('is a no-op when the provider does not implement executeStepAction', async () => {
      const provider = buildMockProvider({ executeStepAction: undefined });
      provider.initiateAuth.mockResolvedValue(mockSession);
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      await expect(controller.executeStepAction()).resolves.toBeUndefined();
    });
  });

  describe('requestEmailLoginCode', () => {
    it('delegates to the active provider', async () => {
      const provider = buildMockProvider();
      provider.requestEmailLoginCode = jest.fn().mockResolvedValue(undefined);
      provider.initiateAuth.mockResolvedValue(mockSession);
      const controller = buildController(provider);

      await controller.initiateAuth('US');
      await controller.requestEmailLoginCode('user@example.com');

      expect(provider.requestEmailLoginCode).toHaveBeenCalledWith(
        'user@example.com',
      );
    });

    it('throws when no session has been initiated', async () => {
      const controller = buildController(buildMockProvider());

      await expect(
        controller.requestEmailLoginCode('user@example.com'),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Unknown });
    });
  });

  describe('logout', () => {
    it('calls provider.logout, removes tokens, sets isAuthenticated to false', async () => {
      const provider = buildMockProvider();
      provider.logout.mockResolvedValue(undefined);
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider, {
        isAuthenticated: true,
        providerUserId: 'baanx-user-1',
      });

      await controller.logout();

      expect(provider.logout).toHaveBeenCalledWith(mockTokenSet);
      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(controller.state.isAuthenticated).toBe(false);
      expect(controller.state.providerUserId).toBeNull();
      expect(controller.state.lastUnauthenticatedReason).toBeNull();
    });

    it('still clears local state when provider.logout throws', async () => {
      const provider = buildMockProvider();
      provider.logout.mockRejectedValue(new Error('Server error'));
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider, {
        isAuthenticated: true,
      });

      await controller.logout();

      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(controller.state.isAuthenticated).toBe(false);
      expect(controller.state.lastUnauthenticatedReason).toBeNull();
    });

    it('skips provider.logout call when no tokens exist', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(null);
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider);

      await controller.logout();

      expect(provider.logout).not.toHaveBeenCalled();
      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
    });

    it('clears cardHomeData and resets cardHomeDataStatus to idle on logout', async () => {
      const provider = buildMockProvider();
      provider.logout.mockResolvedValue(undefined);
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider, {
        isAuthenticated: true,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
        cardHomeDataError: {
          reason: 'network',
          code: null,
          statusCode: null,
          at: 1,
        },
      });

      await controller.logout();

      expect(controller.state.cardHomeData).toBeNull();
      expect(controller.state.cardHomeDataStatus).toBe('idle');
      expect(controller.state.cardHomeDataError).toBeNull();
    });

    it('clears redeem withdrawal state on logout', async () => {
      const provider = buildMockProvider();
      provider.logout.mockResolvedValue(undefined);
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider, {
        isAuthenticated: true,
        redeemWithdrawal: {
          mode: 'cashback',
          status: 'monitoring',
          txHash: '0x123',
          chainId: '0xe708',
          submittedAt: 1,
          error: null,
        } as unknown as Record<string, null>,
      });

      await controller.logout();

      expect(controller.state.redeemWithdrawal).toBeNull();
    });
  });

  describe('clearLastUnauthenticatedReason', () => {
    it('clears the stored reason when one is set', () => {
      const provider = buildMockProvider();
      const controller = buildController(provider, {
        lastUnauthenticatedReason: 'onboarding_token_revoked',
      });

      controller.clearLastUnauthenticatedReason();

      expect(controller.state.lastUnauthenticatedReason).toBeNull();
    });

    it('is a no-op when no reason is set', () => {
      const provider = buildMockProvider();
      const controller = buildController(provider);
      const updateSpy = jest.spyOn(
        controller as unknown as { update: () => void },
        'update',
      );

      controller.clearLastUnauthenticatedReason();

      expect(controller.state.lastUnauthenticatedReason).toBeNull();
      expect(updateSpy).not.toHaveBeenCalled();
    });
  });

  describe('resetAll', () => {
    function buildMultiProviderController(
      stateOverrides: Partial<typeof defaultCardControllerState> = {},
    ) {
      const baanx = buildMockProvider();
      const other = buildMockProvider({ id: CardProviderIds.Immersve });
      const controller = new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger: buildMessenger(),
        providers: { baanx, [CardProviderIds.Immersve]: other },
        state: { activeProviderId: 'baanx', ...stateOverrides },
      });
      return { controller, baanx, other };
    }

    it('removes tokens and onboarding data for every registered provider', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller, baanx, other } = buildMultiProviderController({
        isAuthenticated: true,
      });

      await controller.resetAll();

      expect(baanx.logout).toHaveBeenCalledWith(mockTokenSet);
      expect(other.logout).toHaveBeenCalledWith(mockTokenSet);
      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(mockTokenStore.remove).toHaveBeenCalledWith(
        CardProviderIds.Immersve,
      );
      expect(mockOnboardingStore.remove).toHaveBeenCalledWith('baanx');
      expect(mockOnboardingStore.remove).toHaveBeenCalledWith(
        CardProviderIds.Immersve,
      );
    });

    it('continues cleanup when provider.logout throws', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller, baanx } = buildMultiProviderController({
        isAuthenticated: true,
      });
      baanx.logout.mockRejectedValue(new Error('Server error'));

      await controller.resetAll();

      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(mockOnboardingStore.remove).toHaveBeenCalledWith('baanx');
      expect(controller.state.isAuthenticated).toBe(false);
    });

    it('skips provider.logout when no tokens exist but still clears stores', async () => {
      mockTokenStore.get.mockResolvedValue(null);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller, baanx } = buildMultiProviderController();

      await controller.resetAll();

      expect(baanx.logout).not.toHaveBeenCalled();
      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(mockOnboardingStore.remove).toHaveBeenCalledWith('baanx');
    });

    it('resets controller state to defaults', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller } = buildMultiProviderController({
        isAuthenticated: true,
        selectedCountry: 'US',
        providerData: { baanx: { location: 'us' } },
      });

      await controller.resetAll();

      expect(controller.state).toStrictEqual(defaultCardControllerState);
    });

    it('dispatches resetCardState to wipe the redux card slice', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller } = buildMultiProviderController();

      await controller.resetAll();

      expect(resetCardState).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'card/resetCardState',
      });
    });

    it('clears all data without reading the card feature flag', async () => {
      // buildMessenger() registers no action handlers, so any messenger.call
      // (e.g. a feature-flag lookup) would throw. resetAll completing proves
      // it is not gated on the flag.
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller } = buildMultiProviderController({
        isAuthenticated: true,
      });

      await expect(controller.resetAll()).resolves.toBeUndefined();
      expect(controller.state.isAuthenticated).toBe(false);
    });

    it('continues with remaining providers when one provider cleanup rejects', async () => {
      mockTokenStore.get
        .mockRejectedValueOnce(new Error('keychain read failed'))
        .mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      mockOnboardingStore.remove.mockResolvedValue(true);
      const { controller, other } = buildMultiProviderController({
        isAuthenticated: true,
      });

      await controller.resetAll();

      expect(other.logout).toHaveBeenCalledWith(mockTokenSet);
      expect(mockTokenStore.remove).toHaveBeenCalledWith(
        CardProviderIds.Immersve,
      );
      expect(controller.state).toStrictEqual(defaultCardControllerState);
    });
  });

  describe('validateAndRefreshSession', () => {
    it('returns isAuthenticated:false when no tokens exist', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(null);
      const controller = buildController(provider);

      const result = await controller.validateAndRefreshSession();

      expect(result).toStrictEqual({ isAuthenticated: false });
      expect(controller.state.isAuthenticated).toBe(false);
    });

    it('returns isAuthenticated:true with location when tokens are valid', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      const controller = buildController(provider);

      const result = await controller.validateAndRefreshSession();

      expect(result).toStrictEqual({
        isAuthenticated: true,
        location: 'international',
      });
      expect(controller.state.isAuthenticated).toBe(true);
    });

    it('stays authenticated when selected EVM account differs from tokens.accountAddress', async () => {
      const immersveTokens: CardAuthTokens = {
        ...mockTokenSet,
        accountAddress: '0xloginaccount',
        cardholderAccountId: 'cardholder-1',
      };
      const provider = buildMockProvider({ id: 'immersve' });
      mockTokenStore.get.mockResolvedValue(immersveTokens);
      provider.validateTokens.mockReturnValue('valid');
      const messenger = buildMessengerWithEvmAccount('0xotheraccount');
      const controller = new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger,
        providers: { immersve: provider },
        state: { activeProviderId: 'immersve', isAuthenticated: true },
      });

      const result = await controller.validateAndRefreshSession();

      expect(result).toStrictEqual({
        isAuthenticated: true,
        location: 'international',
      });
      expect(controller.state.isAuthenticated).toBe(true);
    });

    it('refreshes tokens and returns authenticated when needs_refresh', async () => {
      const provider = buildMockProvider();
      const refreshedTokens: CardAuthTokens = {
        ...mockTokenSet,
        accessToken: 'new-at',
      };
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('needs_refresh');
      provider.refreshTokens.mockResolvedValue(refreshedTokens);
      mockTokenStore.set.mockResolvedValue(true);
      const controller = buildController(provider);

      const result = await controller.validateAndRefreshSession();

      expect(provider.refreshTokens).toHaveBeenCalledWith(mockTokenSet);
      expect(mockTokenStore.set).toHaveBeenCalledWith('baanx', refreshedTokens);
      expect(result).toStrictEqual({
        isAuthenticated: true,
        location: 'international',
      });
    });

    it('keeps the session profile tag across a refresh', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue({
        ...mockTokenSet,
        profileId: 'profile-1',
      });
      provider.validateTokens.mockReturnValue('needs_refresh');
      provider.refreshTokens.mockResolvedValue({
        ...mockTokenSet,
        accessToken: 'new-at',
      });
      mockTokenStore.set.mockResolvedValue(true);
      const controller = buildController(provider);

      await controller.validateAndRefreshSession();

      expect(mockTokenStore.set).toHaveBeenCalledWith(
        'baanx',
        expect.objectContaining({
          accessToken: 'new-at',
          profileId: 'profile-1',
        }),
      );
    });

    it('clears tokens and returns unauthenticated when the provider rejects the refresh token', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('needs_refresh');
      provider.refreshTokens.mockRejectedValue(
        new CardProviderError(
          CardProviderErrorCode.InvalidCredentials,
          'Refresh token rejected',
          401,
        ),
      );
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider);

      const result = await controller.validateAndRefreshSession();

      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(result).toStrictEqual({ isAuthenticated: false });
      expect(controller.state.isAuthenticated).toBe(false);
    });

    it('keeps tokens and auth state when refresh fails transiently', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('needs_refresh');
      provider.refreshTokens.mockRejectedValue(
        new CardProviderError(CardProviderErrorCode.Network, 'offline', 0),
      );
      const controller = buildController(provider, { isAuthenticated: true });

      const result = await controller.validateAndRefreshSession();

      expect(mockTokenStore.remove).not.toHaveBeenCalled();
      // No fresh tokens could be minted for THIS call…
      expect(result).toStrictEqual({ isAuthenticated: false });
      // …but the session survives so a later call can retry the refresh.
      expect(controller.state.isAuthenticated).toBe(true);
    });

    it('clears tokens and returns unauthenticated when tokens are expired', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('expired');
      mockTokenStore.remove.mockResolvedValue(true);
      const controller = buildController(provider);

      const result = await controller.validateAndRefreshSession();

      expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
      expect(result).toStrictEqual({ isAuthenticated: false });
      expect(controller.state.isAuthenticated).toBe(false);
    });

    it('persists location in providerData when tokens are valid', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue({ ...mockTokenSet, location: 'us' });
      provider.validateTokens.mockReturnValue('valid');
      const controller = buildController(provider);

      await controller.validateAndRefreshSession();

      expect(controller.state.providerData.baanx).toStrictEqual({
        location: 'us',
      });
    });

    it('persists location in providerData after token refresh', async () => {
      const provider = buildMockProvider();
      const refreshedTokens: CardAuthTokens = {
        ...mockTokenSet,
        accessToken: 'new-at',
        location: 'us',
      };
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('needs_refresh');
      provider.refreshTokens.mockResolvedValue(refreshedTokens);
      mockTokenStore.set.mockResolvedValue(true);
      const controller = buildController(provider);

      await controller.validateAndRefreshSession();

      expect(controller.state.providerData.baanx).toStrictEqual({
        location: 'us',
      });
    });

    it('does not fetch card home data when no tokens exist', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(null);
      const controller = buildController(provider);
      const fetchSpy = jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockResolvedValue();

      await controller.validateAndRefreshSession();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not fetch card home data when tokens are valid', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      const controller = buildController(provider);
      const fetchSpy = jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockResolvedValue();

      await controller.validateAndRefreshSession();

      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('syncSessionAfterExternalAuth', () => {
    it('returns early without clearing or refetching when not authenticated', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(null);
      const controller = buildController(provider, {
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      });
      const fetchSpy = jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockResolvedValue();

      await controller.syncSessionAfterExternalAuth();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(controller.state.cardHomeData).toBeNull();
      expect(controller.state.cardHomeDataStatus).toBe('idle');
    });

    it('clears stale card home data and force-refetches when authenticated', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
      const { controller } = buildControllerWithMockMessenger(provider, {
        isAuthenticated: false,
        cardHomeData: {
          ...mockCardHomeData,
          delegationSettings: null,
        } as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      });

      await controller.syncSessionAfterExternalAuth();

      expect(controller.state.isAuthenticated).toBe(true);
      expect(controller.state.cardHomeDataStatus).toBe('success');
      expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);
      expect(provider.getCardHomeData).toHaveBeenCalled();
    });
  });
});

describe('CardController — 401 retry and forced logout', () => {
  const freshTokenSet: CardAuthTokens = {
    ...mockTokenSet,
    accessToken: 'fresh-at',
    refreshToken: 'fresh-rt',
  };

  const unauthorizedError = new CardProviderError(
    CardProviderErrorCode.InvalidCredentials,
    'Authentication failed',
    401,
  );

  const refreshRejectedError = new CardProviderError(
    CardProviderErrorCode.InvalidCredentials,
    'Refresh token rejected',
    401,
  );

  /**
   * Wires CardTokenStore mocks to behave like real storage: get() reflects
   * what set()/remove() last did, starting from `initial`.
   */
  function wireTokenStorage(initial: CardAuthTokens | null) {
    let stored: CardAuthTokens | null = initial;
    mockTokenStore.get.mockImplementation(async () => stored);
    mockTokenStore.set.mockImplementation(async (_pid, tokenSet) => {
      stored = tokenSet as CardAuthTokens;
      return true;
    });
    mockTokenStore.remove.mockImplementation(async () => {
      stored = null;
      return true;
    });
  }

  function buildAuthedProvider(overrides: Partial<ICardProvider> = {}) {
    return buildMockProvider({
      validateTokens: jest.fn().mockReturnValue('valid'),
      getCashbackWallet: jest.fn(),
      ...overrides,
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('refreshes and retries once when a data call is rejected with 401', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock)
      .mockRejectedValueOnce(unauthorizedError)
      .mockResolvedValueOnce({ balance: '1' });
    provider.refreshTokens.mockResolvedValue(freshTokenSet);
    const controller = buildController(provider, { isAuthenticated: true });

    const result = await controller.getCashbackWallet();

    expect(result).toStrictEqual({ balance: '1' });
    expect(provider.refreshTokens).toHaveBeenCalledTimes(1);
    expect(provider.refreshTokens).toHaveBeenCalledWith(mockTokenSet);
    expect(provider.getCashbackWallet).toHaveBeenNthCalledWith(1, mockTokenSet);
    expect(provider.getCashbackWallet).toHaveBeenNthCalledWith(
      2,
      freshTokenSet,
    );
    expect(mockTokenStore.set).toHaveBeenCalledWith('baanx', freshTokenSet);
    expect(controller.state.isAuthenticated).toBe(true);
  });

  it('logs out locally when the refresh token is rejected after a 401', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(
      unauthorizedError,
    );
    provider.refreshTokens.mockRejectedValue(refreshRejectedError);
    const controller = buildController(provider, {
      isAuthenticated: true,
      providerData: { baanx: { location: 'us' } },
    });
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    await expect(controller.getCashbackWallet()).rejects.toBe(
      unauthorizedError,
    );

    expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.lastUnauthenticatedReason).toBeNull();
    expect(controller.state.providerData.baanx).toStrictEqual({});
    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
    // Forced logout must NOT hit the provider's remote logout endpoint.
    expect(provider.logout).not.toHaveBeenCalled();
    // It must repaint card home as unauthenticated.
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('keeps the session when the refresh fails transiently after a 401', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(
      unauthorizedError,
    );
    provider.refreshTokens.mockRejectedValue(
      new CardProviderError(CardProviderErrorCode.Network, 'offline', 0),
    );
    const controller = buildController(provider, { isAuthenticated: true });

    await expect(controller.getCashbackWallet()).rejects.toBe(
      unauthorizedError,
    );

    expect(mockTokenStore.remove).not.toHaveBeenCalled();
    expect(controller.state.isAuthenticated).toBe(true);
  });

  it('logs out when the retried call is rejected again after a successful refresh', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(
      unauthorizedError,
    );
    provider.refreshTokens.mockResolvedValue(freshTokenSet);
    const controller = buildController(provider, { isAuthenticated: true });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.getCashbackWallet()).rejects.toBe(
      unauthorizedError,
    );

    expect(provider.getCashbackWallet).toHaveBeenCalledTimes(2);
    expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
    expect(controller.state.isAuthenticated).toBe(false);
  });

  it('logs out when a 401 occurs and no refresh token exists', async () => {
    wireTokenStorage({ ...mockTokenSet, refreshToken: undefined });
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(
      unauthorizedError,
    );
    const controller = buildController(provider, { isAuthenticated: true });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.getCashbackWallet()).rejects.toBe(
      unauthorizedError,
    );

    expect(provider.refreshTokens).not.toHaveBeenCalled();
    expect(mockTokenStore.remove).toHaveBeenCalledWith('baanx');
    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.lastUnauthenticatedReason).toBe(
      'onboarding_token_revoked',
    );
  });

  it('keeps onboarding token revoked reason after unauthenticated repaint', async () => {
    wireTokenStorage({ ...mockTokenSet, refreshToken: undefined });
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(
      unauthorizedError,
    );
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
    });

    await expect(controller.getCashbackWallet()).rejects.toBe(
      unauthorizedError,
    );
    await waitForCondition(
      () => controller.state.cardHomeDataStatus === 'success',
    );

    expect(controller.state.cardHomeData).toStrictEqual(
      emptyCardHomeData() as unknown as Record<string, Json>,
    );
    expect(provider.getCardHomeData).not.toHaveBeenCalled();
    expect(controller.state.lastUnauthenticatedReason).toBe(
      'onboarding_token_revoked',
    );
  });

  it('does not attempt a refresh for non-401 errors', async () => {
    wireTokenStorage(mockTokenSet);
    const serverError = new CardProviderError(
      CardProviderErrorCode.ServerError,
      'Server error',
      500,
    );
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock).mockRejectedValue(serverError);
    const controller = buildController(provider, { isAuthenticated: true });

    await expect(controller.getCashbackWallet()).rejects.toBe(serverError);

    expect(provider.refreshTokens).not.toHaveBeenCalled();
    expect(controller.state.isAuthenticated).toBe(true);
  });

  it('deduplicates concurrent forced refreshes', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock)
      .mockRejectedValueOnce(unauthorizedError)
      .mockRejectedValueOnce(unauthorizedError)
      .mockResolvedValue({ balance: '1' });
    let resolveRefresh: (tokens: CardAuthTokens) => void = () => undefined;
    provider.refreshTokens.mockReturnValue(
      new Promise<CardAuthTokens>((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    const controller = buildController(provider, { isAuthenticated: true });

    const first = controller.getCashbackWallet();
    const second = controller.getCashbackWallet();
    await waitForCondition(
      () => provider.refreshTokens.mock.calls.length === 1,
    );
    resolveRefresh(freshTokenSet);

    await expect(first).resolves.toStrictEqual({ balance: '1' });
    await expect(second).resolves.toStrictEqual({ balance: '1' });
    expect(provider.refreshTokens).toHaveBeenCalledTimes(1);
  });

  it('reuses tokens already refreshed by a concurrent caller without re-refreshing', async () => {
    const newerTokenSet: CardAuthTokens = {
      ...mockTokenSet,
      accessToken: 'newer-at',
    };
    // getValidTokens() sees the stale set; the #forceRefresh re-read sees
    mockTokenStore.get
      .mockResolvedValueOnce(mockTokenSet)
      .mockResolvedValue(newerTokenSet);
    const provider = buildAuthedProvider();
    (provider.getCashbackWallet as jest.Mock)
      .mockRejectedValueOnce(unauthorizedError)
      .mockResolvedValueOnce({ balance: '1' });
    const controller = buildController(provider, { isAuthenticated: true });

    const result = await controller.getCashbackWallet();

    expect(result).toStrictEqual({ balance: '1' });
    expect(provider.refreshTokens).not.toHaveBeenCalled();
    expect(provider.getCashbackWallet).toHaveBeenNthCalledWith(
      2,
      newerTokenSet,
    );
  });

  it('repaints card home as empty after a forced logout', async () => {
    wireTokenStorage(mockTokenSet);
    const provider = buildAuthedProvider();
    provider.getCardHomeData.mockRejectedValue(unauthorizedError);
    provider.refreshTokens.mockRejectedValue(refreshRejectedError);
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
    });

    await controller.fetchCardHomeData();
    await waitForCondition(() => controller.state.isAuthenticated === false);
    await waitForCondition(
      () => controller.state.cardHomeDataStatus === 'success',
    );

    expect(provider.getCardHomeData).toHaveBeenCalled();
    expect(controller.state.cardHomeData).toStrictEqual(
      emptyCardHomeData() as unknown as Record<string, Json>,
    );
    expect(controller.state.cardHomeDataStatus).toBe('success');
  });
});

describe('CardController — event subscriptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('subscribes to KeyringController:unlock on construction', () => {
    const mockMessenger = buildMockMessenger();
    new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: {},
    });

    expect(mockMessenger.subscribe).toHaveBeenCalledWith(
      'KeyringController:unlock',
      expect.any(Function),
    );
  });

  it('subscribes to AccountTreeController:stateChange on construction', () => {
    const mockMessenger = buildMockMessenger();
    new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: {},
    });

    expect(mockMessenger.subscribe).toHaveBeenCalledWith(
      'AccountTreeController:stateChange',
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('includes selectedAccountGroup in the AccountTreeController subscription key', () => {
    const mockMessenger = buildMockMessenger();
    new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: {},
    });

    const selector = (mockMessenger.subscribe as jest.Mock).mock.calls.find(
      ([event]: [string]) => event === 'AccountTreeController:stateChange',
    )?.[2] as (state: {
      selectedAccountGroup?: string;
      accountTree?: { wallets?: Record<string, unknown> };
    }) => string;

    expect(
      selector({
        selectedAccountGroup: 'entropy:wallet1/0',
        accountTree: { wallets: {} },
      }),
    ).toBe('entropy:wallet1/0|');
    expect(
      selector({
        selectedAccountGroup: 'entropy:wallet1/1',
        accountTree: { wallets: {} },
      }),
    ).toBe('entropy:wallet1/1|');
  });

  it('subscribes to RemoteFeatureFlagController:stateChange on construction', () => {
    const mockMessenger = buildMockMessenger();
    new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: {},
    });

    expect(mockMessenger.subscribe).toHaveBeenCalledWith(
      'RemoteFeatureFlagController:stateChange',
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('clears card home data without fetching when the card feature flag changes', () => {
    const provider = buildMockProvider();
    const { controller, messenger } = buildControllerWithMockMessenger(
      provider,
      {
        isAuthenticated: true,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      },
    );
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    const remoteFeatureFlagHandler = (
      messenger.subscribe as jest.Mock
    ).mock.calls.find(
      ([event]) => event === 'RemoteFeatureFlagController:stateChange',
    )?.[1];

    remoteFeatureFlagHandler?.('{}');

    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls validateAndRefreshSession on KeyringController:unlock', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(null);

    const mockMessenger = buildMockMessenger();
    (mockMessenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return { internalAccounts: { accounts: {} } };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });

    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });

    const validateSpy = jest
      .spyOn(controller, 'validateAndRefreshSession')
      .mockResolvedValue({ isAuthenticated: false });
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    // Simulate unlock event
    const unlockHandler = (
      mockMessenger.subscribe as jest.Mock
    ).mock.calls.find(([event]) => event === 'KeyringController:unlock')?.[1];
    await unlockHandler?.();
    await Promise.resolve();

    expect(validateSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('prefetches card home data on unlock when the Card session is authenticated', async () => {
    const provider = buildMockProvider();
    const mockMessenger = buildMessengerForUnlock();
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });
    jest
      .spyOn(controller, 'validateAndRefreshSession')
      .mockResolvedValue({ isAuthenticated: true });
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    getHandler(mockMessenger, 'KeyringController:unlock')?.();
    await Promise.resolve();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith({});
  });

  function buildMessengerForUnlock() {
    const mockMessenger = buildMockMessenger();
    (mockMessenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return { internalAccounts: { accounts: {} } };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });
    return mockMessenger;
  }

  function getHandler(messenger: CardControllerMessenger, event: string) {
    return (messenger.subscribe as jest.Mock).mock.calls.find(
      ([subscribedEvent]) => subscribedEvent === event,
    )?.[1];
  }

  it('ignores KeyringController:unlock while a reset is in progress', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(null);
    const mockMessenger = buildMessengerForUnlock();
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });
    const validateSpy = jest
      .spyOn(controller, 'validateAndRefreshSession')
      .mockResolvedValue({ isAuthenticated: false });

    controller.setResetInProgress(true);
    await getHandler(mockMessenger, 'KeyringController:unlock')?.();

    expect(validateSpy).not.toHaveBeenCalled();
  });

  it('ignores AccountTreeController:stateChange while a reset is in progress', () => {
    const provider = buildMockProvider();
    const { controller, messenger } =
      buildControllerWithMockMessenger(provider);
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    controller.setResetInProgress(true);
    getHandler(messenger, 'AccountTreeController:stateChange')?.('acc-key');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ignores RemoteFeatureFlagController:stateChange while a reset is in progress', () => {
    const provider = buildMockProvider();
    const { controller, messenger } = buildControllerWithMockMessenger(
      provider,
      {
        isAuthenticated: true,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      },
    );
    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    controller.setResetInProgress(true);
    getHandler(messenger, 'RemoteFeatureFlagController:stateChange')?.('{}');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(controller.state.cardHomeData).not.toBeNull();
  });

  it('resumes reactive fetching after setResetInProgress(false)', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(null);
    const mockMessenger = buildMessengerForUnlock();
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: mockMessenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });
    const validateSpy = jest
      .spyOn(controller, 'validateAndRefreshSession')
      .mockResolvedValue({ isAuthenticated: false });

    controller.setResetInProgress(true);
    controller.setResetInProgress(false);
    await getHandler(mockMessenger, 'KeyringController:unlock')?.();

    expect(validateSpy).toHaveBeenCalledTimes(1);
  });
});

describe('CardController — fetchCardHomeData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('clears a persisted logged-out card home snapshot at init', () => {
    const provider = buildMockProvider();
    const controller = buildController(provider, {
      isAuthenticated: false,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataAddress: '0xabc',
      cardHomeDataStatus: 'success',
      cardHomeDataError: { reason: 'stale' } as unknown as Record<string, Json>,
    });

    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataAddress).toBeNull();
    expect(controller.state.cardHomeDataError).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
  });

  it('keeps a persisted card home snapshot when the session is authenticated', () => {
    const provider = buildMockProvider();
    const controller = buildController(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataAddress: '0xabc',
      cardHomeDataStatus: 'success',
    });

    expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);
    expect(controller.state.cardHomeDataAddress).toBe('0xabc');
    expect(controller.state.cardHomeDataStatus).toBe('success');
  });

  it('sets cardHomeDataStatus to success and populates cardHomeData on happy path', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);
    expect(controller.state.cardHomeDataError).toBeNull();
  });

  it('keeps cardHomeData and records an error when a later fetch throws', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    await controller.fetchCardHomeData({ force: true });

    expect(controller.state.cardHomeDataStatus).toBe('error');
    expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);
    expect(controller.state.cardHomeDataError).toEqual(
      expect.objectContaining({ reason: 'unknown' }),
    );
  });

  it('marks the session as fetched so persisted data is revalidated only once', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    expect(controller.state.cardHomeDataFetchedThisSession).toBe(false);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataFetchedThisSession).toBe(true);
  });

  it('marks the session as fetched even when the request fails', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataFetchedThisSession).toBe(true);
  });

  it('holds status at success while revalidating restored data, so the card never blanks', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    let resolveFetch: (data: CardHomeData) => void = () => undefined;
    provider.getCardHomeData.mockReturnValue(
      new Promise<CardHomeData>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'success',
      cardHomeDataAddress: '0xabc',
    });

    const pending = controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);

    resolveFetch(mockCardHomeData);
    await pending;

    expect(controller.state.cardHomeDataStatus).toBe('success');
  });

  it('keeps restored data visible when the revalidation fails', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'success',
      cardHomeDataAddress: '0xabc',
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeData).toStrictEqual(mockCardHomeData);
  });

  it('leaves the freshness window open when a silent revalidation fails, so the retry is not throttled', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'success',
      cardHomeDataAddress: '0xabc',
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeDataError).toBeNull();

    provider.getCardHomeData.mockClear();
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    await controller.fetchCardHomeData();

    expect(provider.getCardHomeData).toHaveBeenCalledTimes(1);
    expect(controller.state.cardHomeDataStatus).toBe('success');
  });

  it('shows the loading state for a forced refresh even when data was restored', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    let resolveFetch: (data: CardHomeData) => void = () => undefined;
    provider.getCardHomeData.mockReturnValue(
      new Promise<CardHomeData>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'success',
      cardHomeDataAddress: '0xabc',
    });

    const pending = controller.fetchCardHomeData({ force: true });

    expect(controller.state.cardHomeDataStatus).toBe('loading');

    resolveFetch(mockCardHomeData);
    await pending;

    expect(controller.state.cardHomeDataStatus).toBe('success');
  });

  it('recovers a status persisted as loading — a process death mid-fetch cannot strand the card', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider, {
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'loading',
    });

    await controller.fetchCardHomeData();

    // Must reach a terminal status; holding 'loading' steady would leave
    // selectIsCardStateResolved false for the rest of the session.
    expect(controller.state.cardHomeDataStatus).toBe('error');
  });

  it('promotes a forced refresh that joins an in-flight silent revalidation', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    let rejectFetch: (error: Error) => void = () => undefined;
    provider.getCardHomeData.mockReturnValue(
      new Promise<CardHomeData>((_resolve, reject) => {
        rejectFetch = reject;
      }),
    );
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, Json>,
      cardHomeDataStatus: 'success',
      cardHomeDataAddress: '0xabc',
    });

    const silent = controller.fetchCardHomeData();
    expect(controller.state.cardHomeDataStatus).toBe('success');

    const forced = controller.fetchCardHomeData({ force: true });
    expect(controller.state.cardHomeDataStatus).toBe('loading');

    rejectFetch(new Error('API error'));
    await silent;
    await forced;

    expect(controller.state.cardHomeDataStatus).toBe('error');
  });

  it('still reports loading then error for a first-ever fetch with no restored data', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('error');
  });

  it('sets cardHomeDataStatus to error and leaves cardHomeData null on provider throw', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('error');
    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataError).toEqual(
      expect.objectContaining({ reason: 'unknown' }),
    );
  });

  it('traces the request and marks the span successful on the happy path', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(mockTrace).toHaveBeenCalledWith(
      {
        name: TraceName.CardHomeDataFetch,
        op: TraceOperation.CardDataFetch,
        tags: { is_authenticated: false },
      },
      expect.any(Function),
    );
    expect(mockAnnotateTrace).toHaveBeenCalledWith(undefined, {
      success: true,
    });
  });

  it('marks the span failed with the error name when the provider throws', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new TypeError('API error'));
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(mockAnnotateTrace).toHaveBeenCalledWith(undefined, {
      success: false,
      error_name: 'TypeError',
      reason: 'unknown',
    });
  });

  it('deduplicates concurrent calls — provider fetched only once', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');

    let resolveFetch: (data: CardHomeData) => void = () => undefined;
    provider.getCardHomeData.mockReturnValue(
      new Promise<CardHomeData>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const { controller } = buildControllerWithMockMessenger(provider);

    const p1 = controller.fetchCardHomeData();
    const p2 = controller.fetchCardHomeData();

    resolveFetch(mockCardHomeData);
    await Promise.all([p1, p2]);

    expect(provider.getCardHomeData).toHaveBeenCalledTimes(1);
  });

  it('drops stale response after logout increments the generation counter', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.logout.mockResolvedValue(undefined);
    mockTokenStore.remove.mockResolvedValue(true);

    let resolveFetch: (data: CardHomeData) => void = () => undefined;
    provider.getCardHomeData.mockReturnValue(
      new Promise<CardHomeData>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const { controller } = buildControllerWithMockMessenger(provider);

    const fetchPromise = controller.fetchCardHomeData();
    await controller.logout();

    resolveFetch(mockCardHomeData);
    await fetchPromise;

    // State should remain as logout left it, not updated with stale data
    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
  });

  it('sets cardHomeDataStatus to error when no EVM address is selected', async () => {
    const provider = buildMockProvider();
    const messenger = buildMockMessenger();
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return { internalAccounts: { accounts: {}, selectedAccount: '' } };
      }
      return undefined;
    });
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('error');
    expect(controller.state.cardHomeDataError).toEqual(
      expect.objectContaining({ reason: 'no_evm_address' }),
    );
    expect(provider.getCardHomeData).not.toHaveBeenCalled();
  });

  it('uses the EVM account from the selected account group when selectedAccount is Solana', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const messenger = buildMockMessenger();
    const evmAddress = '0xfe0fc6e921ab1cce1ba40efd8ef63658583dc16d';
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'evm-id': {
                address: evmAddress,
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
              'sol-id': {
                address: 'BHpoGWekgQM7pbBhvKPWedk3FnSSsk3NG7tTXEqzrVSN',
                type: 'solana:data-account',
                scopes: ['solana:mainnet'],
              },
            },
            selectedAccount: 'sol-id',
          },
        };
      }
      if (
        action === 'AccountTreeController:getAccountFromSelectedAccountGroup'
      ) {
        return {
          address: evmAddress,
          type: 'eip155:eoa',
          scopes: ['eip155:0'],
        };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeDataError).toBeNull();
    expect(provider.getCardHomeData).toHaveBeenCalledWith(
      evmAddress,
      expect.anything(),
    );
  });

  it('uses the group EVM account even when selectedAccount points at a Solana account in a different group', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(null);
    const messenger = buildMockMessenger();
    const cardholderAddress = '0xfe0fc6e921ab1cce1ba40efd8ef63658583dc16d';
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'cardholder-evm': {
                address: cardholderAddress,
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
              'other-sol': {
                address: '4jMp7YS35raCdfn84tLh64TKzGYpXLd1afwQZnb1rbzU',
                type: 'solana:data-account',
                scopes: ['solana:mainnet'],
              },
              'other-evm': {
                address: '0x6e8e411de25a3cf040330a9916cdf8653cec86ce',
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
            },
            selectedAccount: 'other-sol',
          },
        };
      }
      if (
        action === 'AccountTreeController:getAccountFromSelectedAccountGroup'
      ) {
        return {
          address: cardholderAddress,
          type: 'eip155:eoa',
          scopes: ['eip155:0'],
        };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: { baanx: provider },
      state: {
        activeProviderId: 'baanx',
      },
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(controller.state.cardHomeDataError).toBeNull();
    expect(controller.state.cardHomeDataAddress).toBe(cardholderAddress);
    expect(provider.getCardHomeData).not.toHaveBeenCalled();
  });

  it('falls back to the legacy selectedAccount when the group action returns a non-EVM account', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const messenger = buildMockMessenger();
    const legacyEvmAddress = '0x6e8e411de25a3cf040330a9916cdf8653cec86ce';
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'legacy-evm': {
                address: legacyEvmAddress,
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
              'group-sol': {
                address: '4jMp7YS35raCdfn84tLh64TKzGYpXLd1afwQZnb1rbzU',
                type: 'solana:data-account',
                scopes: ['solana:mainnet'],
              },
            },
            selectedAccount: 'legacy-evm',
          },
        };
      }
      if (
        action === 'AccountTreeController:getAccountFromSelectedAccountGroup'
      ) {
        return {
          address: '4jMp7YS35raCdfn84tLh64TKzGYpXLd1afwQZnb1rbzU',
          type: 'solana:data-account',
          scopes: ['solana:mainnet'],
        };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: { baanx: provider },
      state: { activeProviderId: 'baanx' },
    });

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('success');
    expect(provider.getCardHomeData).toHaveBeenCalledWith(
      legacyEvmAddress,
      expect.anything(),
    );
  });

  it('classifies auth failures with reason auth_expired', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(
      new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Not authenticated',
        401,
      ),
    );
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();

    expect(controller.state.cardHomeDataStatus).toBe('error');
    expect(controller.state.cardHomeDataError).toEqual(
      expect.objectContaining({
        reason: 'auth_expired',
        statusCode: 401,
        code: CardProviderErrorCode.InvalidCredentials,
      }),
    );
  });

  it('skips a second fetch within the freshness window', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();
    await controller.fetchCardHomeData();

    expect(provider.getCardHomeData).toHaveBeenCalledTimes(1);
  });

  it('bypasses the freshness window when force is true', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();
    await controller.fetchCardHomeData({ force: true });

    expect(provider.getCardHomeData).toHaveBeenCalledTimes(2);
  });

  it('stamps freshness on error so automatic retries back off', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.getCardHomeData.mockRejectedValue(new Error('API error'));
    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.fetchCardHomeData();
    expect(controller.state.cardHomeDataStatus).toBe('error');

    provider.getCardHomeData.mockClear();
    provider.getCardHomeData.mockResolvedValue(mockCardHomeData);
    await controller.fetchCardHomeData();

    expect(provider.getCardHomeData).not.toHaveBeenCalled();
    expect(controller.state.cardHomeDataStatus).toBe('error');
  });
});

describe('CardController — freezeCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applies optimistic frozen status before API call resolves', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');

    let resolveFreeze: () => void = () => undefined;
    provider.freezeCard.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveFreeze = resolve;
      }),
    );
    provider.getCardHomeData.mockResolvedValue({
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    });

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    const freezePromise = controller.freezeCard('card-1');

    // Optimistic state applied immediately
    const optimisticData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(optimisticData?.card?.status).toBe(CardStatus.FROZEN);

    resolveFreeze();
    await freezePromise;
  });

  it('replaces the home data with a fresh provider fetch after a successful freeze', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockResolvedValue(undefined);
    provider.getCardHomeData.mockResolvedValue({
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
      actions: [],
    });

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: {
        ...mockCardHomeData,
        actions: [{ type: 'add_funds', enabled: true }],
      } as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await controller.freezeCard('card-1');

    const finalData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(finalData?.card?.status).toBe(CardStatus.FROZEN);
    expect(finalData?.actions).toEqual([]);
  });

  it('rolls back to previous state when API call fails', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockRejectedValue(new Error('freeze failed'));

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await expect(controller.freezeCard('card-1')).rejects.toThrow(
      'freeze failed',
    );

    const rolledBackData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(rolledBackData?.card?.status).toBe(CardStatus.ACTIVE);
  });

  it('keeps card home data cleared when auth expires during API call', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockRejectedValue(mockUnauthorizedError);
    provider.refreshTokens.mockRejectedValue(mockRefreshRejectedError);
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.freezeCard('card-1')).rejects.toBe(
      mockUnauthorizedError,
    );

    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.cardHomeData).toBeNull();
  });

  it('still calls API when cardHomeData is null (no optimistic patch)', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockResolvedValue(undefined);
    provider.getCardHomeData.mockResolvedValue({
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    });

    const { controller } = buildControllerWithMockMessenger(provider);

    await controller.freezeCard('card-1');

    expect(provider.freezeCard).toHaveBeenCalledWith('card-1', mockTokenSet);
  });

  it('rejects when the post-freeze refresh forces a logout', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockResolvedValue(undefined);
    // Freeze succeeds, but the follow-up getCardHomeData 401s and the refresh is
    // rejected, tearing down the session inside #withAuthRetry.
    provider.getCardHomeData.mockRejectedValue(mockUnauthorizedError);
    provider.refreshTokens.mockRejectedValue(mockRefreshRejectedError);

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.freezeCard('card-1')).rejects.toBe(
      mockUnauthorizedError,
    );

    expect(provider.freezeCard).toHaveBeenCalledWith('card-1', mockTokenSet);
    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.cardHomeData).toBeNull();
  });

  it('resolves and keeps optimistic status when the refresh fails transiently', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.freezeCard.mockResolvedValue(undefined);
    // Refresh fails for a non-auth (transient) reason: session stays intact and
    provider.getCardHomeData.mockRejectedValue(new Error('network blip'));

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: mockCardHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await expect(controller.freezeCard('card-1')).resolves.toBeUndefined();

    expect(controller.state.isAuthenticated).toBe(true);
    const finalData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(finalData?.card?.status).toBe(CardStatus.FROZEN);
  });
});

describe('CardController — unfreezeCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applies optimistic active status before API call resolves', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');

    let resolveUnfreeze: () => void = () => undefined;
    provider.unfreezeCard.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveUnfreeze = resolve;
      }),
    );
    provider.getCardHomeData.mockResolvedValue({
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.ACTIVE },
    });

    const frozenHomeData = {
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: frozenHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    const unfreezePromise = controller.unfreezeCard('card-1');

    const optimisticData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(optimisticData?.card?.status).toBe(CardStatus.ACTIVE);

    resolveUnfreeze();
    await unfreezePromise;
  });

  it('restores Add funds from a fresh provider fetch after a successful unfreeze', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.unfreezeCard.mockResolvedValue(undefined);
    provider.getCardHomeData.mockResolvedValue({
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.ACTIVE },
      actions: [{ type: 'add_funds', enabled: true }],
    });

    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: {
        ...mockCardHomeData,
        card: { ...mockCard, status: CardStatus.FROZEN },
        actions: [],
      } as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await controller.unfreezeCard('card-1');

    const finalData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(finalData?.card?.status).toBe(CardStatus.ACTIVE);
    expect(finalData?.actions).toEqual([{ type: 'add_funds', enabled: true }]);
  });

  it('rolls back to frozen status when unfreeze API call fails', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.unfreezeCard.mockRejectedValue(new Error('unfreeze failed'));

    const frozenHomeData = {
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: frozenHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await expect(controller.unfreezeCard('card-1')).rejects.toThrow(
      'unfreeze failed',
    );

    const rolledBackData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(rolledBackData?.card?.status).toBe(CardStatus.FROZEN);
  });

  it('keeps card home data cleared when auth expires during API call', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.unfreezeCard.mockRejectedValue(mockUnauthorizedError);
    provider.refreshTokens.mockRejectedValue(mockRefreshRejectedError);
    const frozenHomeData = {
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: frozenHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.unfreezeCard('card-1')).rejects.toBe(
      mockUnauthorizedError,
    );

    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.cardHomeData).toBeNull();
  });

  it('rejects when the post-unfreeze refresh forces a logout', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.unfreezeCard.mockResolvedValue(undefined);
    // Unfreeze succeeds, but the follow-up getCardHomeData 401s and the refresh
    // is rejected, tearing down the session inside #withAuthRetry.
    provider.getCardHomeData.mockRejectedValue(mockUnauthorizedError);
    provider.refreshTokens.mockRejectedValue(mockRefreshRejectedError);

    const frozenHomeData = {
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: frozenHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(controller.unfreezeCard('card-1')).rejects.toBe(
      mockUnauthorizedError,
    );

    expect(provider.unfreezeCard).toHaveBeenCalledWith('card-1', mockTokenSet);
    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.cardHomeData).toBeNull();
  });

  it('resolves and keeps optimistic status when the refresh fails transiently', async () => {
    const provider = buildMockProvider();
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    provider.unfreezeCard.mockResolvedValue(undefined);
    // Refresh fails for a non-auth (transient) reason: session stays intact and
    provider.getCardHomeData.mockRejectedValue(new Error('network blip'));

    const frozenHomeData = {
      ...mockCardHomeData,
      card: { ...mockCard, status: CardStatus.FROZEN },
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: frozenHomeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await expect(controller.unfreezeCard('card-1')).resolves.toBeUndefined();

    expect(controller.state.isAuthenticated).toBe(true);
    const finalData = controller.state
      .cardHomeData as unknown as typeof mockCardHomeData;
    expect(finalData?.card?.status).toBe(CardStatus.ACTIVE);
  });
});

describe('CardController — updateAssetPriority', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const assetA: CardFundingAsset = {
    ...mockAsset,
    symbol: 'USDC',
    walletAddress: '0xwallet1',
    priority: 1,
    spendableBalance: '0',
  };
  const assetB: CardFundingAsset = {
    ...mockAsset,
    address: '0xusdttoken',
    symbol: 'USDT',
    walletAddress: '0xwallet2',
    priority: 2,
    spendableBalance: '100',
  };

  it('optimistically reorders assets with selected asset at priority 1', async () => {
    const provider = buildMockProvider();
    const mockUpdateAssetPriority =
      provider.updateAssetPriority as jest.MockedFunction<
        NonNullable<ICardProvider['updateAssetPriority']>
      >;
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');

    let resolveUpdate: () => void = () => undefined;
    mockUpdateAssetPriority.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const homeData = { ...mockCardHomeData, fundingAssets: [assetA, assetB] };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: homeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    const updatePromise = controller.updateAssetPriority(assetB, [
      assetA,
      assetB,
    ]);

    // assetB should be priority 1 optimistically
    const optimisticData = controller.state
      .cardHomeData as unknown as typeof homeData;
    expect(optimisticData?.fundingAssets?.[0]?.symbol).toBe('USDT');
    expect(optimisticData?.fundingAssets?.[0]?.priority).toBe(1);

    resolveUpdate();
    await updatePromise;
  });

  it('optimistically updates primaryAsset via pickPrimaryFromReordered', async () => {
    const provider = buildMockProvider();
    const mockUpdateAssetPriority =
      provider.updateAssetPriority as jest.MockedFunction<
        NonNullable<ICardProvider['updateAssetPriority']>
      >;
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    mockUpdateAssetPriority.mockResolvedValue(undefined);

    // assetA has balance '0', assetB has balance '100'
    const homeData = {
      ...mockCardHomeData,
      fundingAssets: [assetA, assetB],
      primaryFundingAsset: assetA,
    };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: homeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    // Promote assetB (has balance) to priority 1
    await controller.updateAssetPriority(assetB, [assetA, assetB]);

    const finalData = controller.state
      .cardHomeData as unknown as typeof homeData;
    // assetB has balance so it should be the primary
    expect(finalData?.primaryFundingAsset?.symbol).toBe('USDT');
  });

  it('rolls back to previous asset order when API call fails', async () => {
    const provider = buildMockProvider();
    const mockUpdateAssetPriority =
      provider.updateAssetPriority as jest.MockedFunction<
        NonNullable<ICardProvider['updateAssetPriority']>
      >;
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    mockUpdateAssetPriority.mockRejectedValue(new Error('update failed'));

    const homeData = { ...mockCardHomeData, fundingAssets: [assetA, assetB] };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: homeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });

    await expect(
      controller.updateAssetPriority(assetB, [assetA, assetB]),
    ).rejects.toThrow('update failed');

    const rolledBackData = controller.state
      .cardHomeData as unknown as typeof homeData;
    // Original order restored
    expect(rolledBackData?.fundingAssets?.[0]?.symbol).toBe('USDC');
  });

  it('keeps card home data cleared when auth expires during API call', async () => {
    const provider = buildMockProvider();
    const mockUpdateAssetPriority =
      provider.updateAssetPriority as jest.MockedFunction<
        NonNullable<ICardProvider['updateAssetPriority']>
      >;
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    mockUpdateAssetPriority.mockRejectedValue(mockUnauthorizedError);
    provider.refreshTokens.mockRejectedValue(mockRefreshRejectedError);
    const homeData = { ...mockCardHomeData, fundingAssets: [assetA, assetB] };
    const { controller } = buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
      cardHomeData: homeData as unknown as Record<string, null>,
      cardHomeDataStatus: 'success',
    });
    jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

    await expect(
      controller.updateAssetPriority(assetB, [assetA, assetB]),
    ).rejects.toBe(mockUnauthorizedError);

    expect(controller.state.isAuthenticated).toBe(false);
    expect(controller.state.cardHomeData).toBeNull();
  });
});

describe('CardController — account switch (#handleAccountSwitch)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function getAccountTreeHandler(
    messenger: jest.Mocked<CardControllerMessenger>,
  ) {
    return (messenger.subscribe as jest.Mock).mock.calls.find(
      ([event]: [string]) => event === 'AccountTreeController:stateChange',
    )?.[1] as ((key: string) => void) | undefined;
  }

  it('clears cardHomeData without fetching when account changes (authenticated)', async () => {
    const provider = buildMockProvider();
    const { controller, messenger } = buildControllerWithMockMessenger(
      provider,
      {
        isAuthenticated: true,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      },
      '0xold',
    );

    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    // Simulate initial trigger (sets previousEvmAddress to '0xold')
    const handler = getAccountTreeHandler(messenger);
    await handler?.('');
    fetchSpy.mockClear();
    // Seed state again (handler cleared it)
    // Change account
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'id-2': {
                address: '0xnew',
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
            },
            selectedAccount: 'id-2',
          },
        };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });

    await handler?.('');

    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('clears cardHomeData without fetching when account changes (unauthenticated)', async () => {
    const provider = buildMockProvider();
    const { controller, messenger } = buildControllerWithMockMessenger(
      provider,
      {
        isAuthenticated: false,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      },
      '0xold',
    );

    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    const handler = getAccountTreeHandler(messenger);
    // First trigger: sets previousEvmAddress to '0xold'
    await handler?.('');
    fetchSpy.mockClear();

    // Switch to new account
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'id-2': {
                address: '0xnew',
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
            },
            selectedAccount: 'id-2',
          },
        };
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    });

    await handler?.('');

    expect(controller.state.cardHomeData).toBeNull();
    expect(controller.state.cardHomeDataStatus).toBe('idle');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not clear state or refetch when address is unchanged', async () => {
    const provider = buildMockProvider();
    const { controller, messenger } = buildControllerWithMockMessenger(
      provider,
      {
        isAuthenticated: true,
        cardHomeData: mockCardHomeData as unknown as Record<string, null>,
        cardHomeDataStatus: 'success',
      },
      '0xabc',
    );

    const fetchSpy = jest
      .spyOn(controller, 'fetchCardHomeData')
      .mockResolvedValue();

    const handler = getAccountTreeHandler(messenger);
    // First trigger: sets previousEvmAddress to '0xabc'
    await handler?.('');
    fetchSpy.mockClear();

    // Same address — no switch
    await handler?.('');

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('CardController — setUserLocation', () => {
  it('writes location to providerData for the active provider', () => {
    const provider = buildMockProvider();
    const controller = buildController(provider);

    controller.setUserLocation('us');

    const providerData = controller.state.providerData as Record<
      string,
      Record<string, string>
    >;
    expect(providerData.baanx.location).toBe('us');
  });

  it('overwrites previous location', () => {
    const provider = buildMockProvider();
    const controller = buildController(provider);

    controller.setUserLocation('us');
    controller.setUserLocation('international');

    const providerData = controller.state.providerData as Record<
      string,
      Record<string, string>
    >;
    expect(providerData.baanx.location).toBe('international');
  });

  it('is a no-op when activeProviderId is falsy', () => {
    const provider = buildMockProvider();
    const controller = buildController(provider, { activeProviderId: null });
    const before = { ...controller.state.providerData };

    controller.setUserLocation('us');

    expect(controller.state.providerData).toStrictEqual(before);
  });
});

describe('CardController — getCapabilities', () => {
  const baseCapabilities = {
    authMethod: 'email_password' as const,
    supportsOTP: true,
    supportsFundingApproval: true,
    supportsFundingLimits: true,
    fundingChains: ['eip155:59144'] as `${string}:${string}`[],
    supportsFreeze: true,
    pushProvisioning: { applePay: true, googlePay: true },
    onboarding: {
      type: 'steps' as const,
      steps: [],
      kycProvider: 'veriff',
    },
    supportsPinView: false,
    supportsPinSet: false,
    supportsCashback: true,
    supportsCredit: true,
    supportsSensitiveDetailsView: false,
    supportsTravel: true,
    supportsMoneyAccountLinking: true,
    usesMoneyAccountDelegationSettings: true,
    reportsVerificationStatus: true,
    supportsTransactionHistory: true,
    supportsContactDetails: false,
  };

  it('returns base capabilities', () => {
    const provider = buildMockProvider({ capabilities: baseCapabilities });
    const controller = buildController(provider);

    const caps = controller.getCapabilities();
    expect(caps.supportsPinView).toBe(false);
    expect(caps.supportsCashback).toBe(true);
  });

  it('returns capabilities for a provider that is not active', () => {
    const baanx = buildMockProvider({
      capabilities: { ...baseCapabilities, supportsMoneyAccountLinking: true },
    });
    const immersve = buildMockProvider({
      id: CardProviderIds.Immersve,
      capabilities: {
        ...baseCapabilities,
        supportsMoneyAccountLinking: false,
      },
    });
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: { baanx, [CardProviderIds.Immersve]: immersve },
      state: { activeProviderId: 'baanx' },
    });

    expect(controller.getCapabilities().supportsMoneyAccountLinking).toBe(true);
    expect(
      controller.getCapabilities(CardProviderIds.Immersve)
        .supportsMoneyAccountLinking,
    ).toBe(false);
  });
});

describe('CardController — data pass-throughs', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function buildAuthenticatedController(provider: jest.Mocked<ICardProvider>) {
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    provider.validateTokens.mockReturnValue('valid');
    return buildControllerWithMockMessenger(provider, {
      isAuthenticated: true,
    });
  }

  function wireRedeemNetworkMessenger(
    messenger: { call: unknown },
    providerRequest: jest.Mock = jest.fn().mockResolvedValue({ status: '0x1' }),
    options: { missingProvider?: boolean } = {},
  ) {
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'id-1': {
                address: '0xabc',
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
            },
            selectedAccount: 'id-1',
          },
        };
      }
      if (action === 'NetworkController:findNetworkClientIdByChainId') {
        return 'linea-client';
      }
      if (action === 'NetworkController:getNetworkClientById') {
        if (options.missingProvider) {
          return { provider: undefined };
        }
        return { provider: { request: providerRequest } };
      }
      return undefined;
    });
    return providerRequest;
  }

  const lineaEstimation = {
    wei: '1',
    eth: '0.001',
    price: '0.5',
    network: 'linea',
  };

  describe('refreshCardStatus', () => {
    it('delegates to provider.getCardDetails', async () => {
      const provider = buildMockProvider();
      const { controller } = buildAuthenticatedController(provider);
      provider.getCardDetails.mockResolvedValue(mockCard);

      const result = await controller.refreshCardStatus();

      expect(result).toStrictEqual(mockCard);
      expect(provider.getCardDetails).toHaveBeenCalled();
    });

    it('returns null on error', async () => {
      const provider = buildMockProvider();
      provider.getCardDetails.mockImplementation(() => {
        throw new CardProviderError(
          CardProviderErrorCode.ServerError,
          'Server error',
          500,
        );
      });
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      const { controller } = buildControllerWithMockMessenger(provider, {
        isAuthenticated: true,
      });

      const result = await controller.refreshCardStatus();

      expect(result).toBeNull();
    });
  });

  describe('getCardDetailsView', () => {
    it('delegates to provider.getCardDetailsView', async () => {
      const mockGetCardDetailsView = jest.fn().mockResolvedValue({
        url: 'https://example.com',
        token: 'view-tok',
      });
      const provider = buildMockProvider({
        getCardDetailsView: mockGetCardDetailsView,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCardDetailsView({
        customCss: { card: 'color:red' },
      });

      expect(result).toStrictEqual({
        url: 'https://example.com',
        token: 'view-tok',
      });
    });

    it('throws when provider does not support getCardDetailsView', async () => {
      const provider = buildMockProvider({ getCardDetailsView: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.getCardDetailsView({ customCss: {} }),
      ).rejects.toThrow('Card details view not supported');
    });
  });

  describe('getCardPinView', () => {
    it('delegates to provider.getCardPinView', async () => {
      const mockGetCardPinView = jest.fn().mockResolvedValue({
        url: 'https://pin.example.com',
        token: 'pin-tok',
      });
      const provider = buildMockProvider({
        getCardPinView: mockGetCardPinView,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCardPinView({
        customCss: { card: 'color:blue' },
      });

      expect(result).toStrictEqual({
        url: 'https://pin.example.com',
        token: 'pin-tok',
      });
    });

    it('throws when provider does not support getCardPinView', async () => {
      const provider = buildMockProvider({ getCardPinView: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.getCardPinView({ customCss: {} }),
      ).rejects.toThrow('Card PIN view not supported');
    });
  });

  describe('setCardPin', () => {
    it('delegates to provider.setCardPin', async () => {
      const mockSetCardPin = jest.fn().mockResolvedValue(undefined);
      const provider = buildMockProvider({
        setCardPin: mockSetCardPin,
      });
      const { controller } = buildAuthenticatedController(provider);

      await controller.setCardPin('card-1', '1337');

      expect(mockSetCardPin).toHaveBeenCalledWith(
        'card-1',
        '1337',
        mockTokenSet,
      );
    });

    it('throws when provider does not support setCardPin', async () => {
      const provider = buildMockProvider({ setCardPin: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.setCardPin('card-1', '1337')).rejects.toThrow(
        'Card PIN set not supported',
      );
    });
  });

  describe('getCardSensitiveDetails', () => {
    it('delegates to provider.getCardSensitiveDetails', async () => {
      const mockGetCardSensitiveDetails = jest.fn().mockResolvedValue({
        pan: '1234123412345678',
        cvv2: '123',
        expiry: '202501',
        embossedName: 'DOE/JOHN',
      });
      const provider = buildMockProvider({
        getCardSensitiveDetails: mockGetCardSensitiveDetails,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCardSensitiveDetails();

      expect(mockGetCardSensitiveDetails).toHaveBeenCalled();
      expect(result).toStrictEqual({
        pan: '1234123412345678',
        cvv2: '123',
        expiry: '202501',
        embossedName: 'DOE/JOHN',
      });
    });

    it('throws when provider does not support getCardSensitiveDetails', async () => {
      const provider = buildMockProvider({
        getCardSensitiveDetails: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCardSensitiveDetails()).rejects.toThrow(
        'Card sensitive details not supported',
      );
    });
  });

  describe('fetchDelegationChallenge', () => {
    it('delegates to provider.fetchDelegationChallenge', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        delegationToken: 'jwt',
        nonce: 'nonce-1',
        expiresAt: '2099-01-01',
      });
      const provider = buildMockProvider({
        fetchDelegationChallenge: mockFetch,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.fetchDelegationChallenge({
        network: 'linea',
        address: '0xabc',
        faucet: true,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        { network: 'linea', address: '0xabc', faucet: true },
        mockTokenSet,
      );
      expect(result).toStrictEqual({
        delegationToken: 'jwt',
        nonce: 'nonce-1',
        expiresAt: '2099-01-01',
      });
    });

    it('throws when provider does not support fetchDelegationChallenge', async () => {
      const provider = buildMockProvider({
        fetchDelegationChallenge: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.fetchDelegationChallenge({
          network: 'linea',
          address: '0xabc',
        }),
      ).rejects.toThrow('Delegation challenge not supported');
    });
  });

  describe('linkMoneyAccountCard', () => {
    const MONEY_ACCOUNT_ADDRESS = '0x000000000000000000000000000000000000dEaD';
    const TOKEN_ADDRESS = '0x0000000000000000000000000000000000000111';
    const DELEGATION_CONTRACT = '0x0000000000000000000000000000000000000222';
    const TX_HASH = '0xtxhash';

    const cardHomeDataWithMonadUsdc = {
      primaryFundingAsset: null,
      fundingAssets: [],
      availableFundingAssets: [],
      card: null,
      account: null,
      alerts: [],
      actions: [],
      delegationSettings: {
        count: 1,
        _links: { self: '/v1/delegation/chain/config' },
        networks: [
          {
            network: 'monad',
            environment: 'production',
            chainId: '143',
            delegationContract: DELEGATION_CONTRACT,
            tokens: {
              veda: {
                symbol: 'veda',
                decimals: 6,
                address: TOKEN_ADDRESS,
              },
            },
          },
        ],
      },
    } as unknown as Record<string, unknown>;

    interface LinkMessengerHandle {
      messenger: jest.Mocked<CardControllerMessenger>;
      emitConfirmed: (overrides?: Record<string, unknown>) => void;
      emitFailed: (errorMessage?: string) => void;
      subscribedHandlers: ((meta: unknown) => void)[];
      addTransactionBatchCalls: unknown[][];
      signPersonalMessageCalls: unknown[][];
      transactionsState: {
        id: string;
        batchId?: string;
        hash?: string;
        status?: string;
        chainId?: string;
        txParams?: { to?: string; from?: string; data?: string };
        nestedTransactions?: { to?: string; data?: string }[];
      }[];
    }

    function buildLinkMessenger({
      addTransactionBatchResult,
      transactionsStateOverride,
      receipt,
    }: {
      addTransactionBatchResult?: () => Promise<{ batchId: string }>;
      transactionsStateOverride?: LinkMessengerHandle['transactionsState'];
      receipt?: unknown;
    } = {}): LinkMessengerHandle {
      const confirmedHandlers: ((meta: unknown) => void)[] = [];
      const failedHandlers: ((payload: unknown) => void)[] = [];
      const addTransactionBatchCalls: unknown[][] = [];
      const signPersonalMessageCalls: unknown[][] = [];
      const transactionsState = transactionsStateOverride ?? [
        { id: 'tx-1', batchId: 'batch-1', hash: TX_HASH },
      ];

      const messenger = buildMockMessenger();

      (messenger.subscribe as jest.Mock).mockImplementation(
        (event: string, handler: (arg: unknown) => void) => {
          if (event === 'TransactionController:transactionConfirmed') {
            confirmedHandlers.push(handler);
          } else if (event === 'TransactionController:transactionFailed') {
            failedHandlers.push(handler);
          }
        },
      );

      (messenger.unsubscribe as jest.Mock).mockImplementation(
        (event: string, handler: (arg: unknown) => void) => {
          if (event === 'TransactionController:transactionConfirmed') {
            const index = confirmedHandlers.indexOf(handler);
            if (index >= 0) confirmedHandlers.splice(index, 1);
          } else if (event === 'TransactionController:transactionFailed') {
            const index = failedHandlers.indexOf(handler);
            if (index >= 0) failedHandlers.splice(index, 1);
          }
        },
      );

      (messenger.call as jest.Mock).mockImplementation(
        (action: string, ...args: unknown[]) => {
          if (action === 'AccountsController:getState') {
            return {
              internalAccounts: {
                accounts: {
                  'id-1': {
                    address: '0xabc',
                    type: 'eip155:eoa',
                    scopes: ['eip155:0'],
                  },
                },
                selectedAccount: 'id-1',
              },
            };
          }
          if (action === 'RemoteFeatureFlagController:getState') {
            return { remoteFeatureFlags: {} };
          }
          if (action === 'KeyringController:signPersonalMessage') {
            signPersonalMessageCalls.push(args);
            return Promise.resolve('0xsig');
          }
          if (action === 'NetworkController:findNetworkClientIdByChainId') {
            return 'monad-mainnet';
          }
          if (action === 'TransactionController:addTransactionBatch') {
            addTransactionBatchCalls.push(args);
            return (
              addTransactionBatchResult?.() ??
              Promise.resolve({ batchId: 'batch-1' })
            );
          }
          if (action === 'TransactionController:getState') {
            return { transactions: transactionsState };
          }
          if (action === 'NetworkController:getNetworkClientById') {
            return {
              provider: {
                request: async () => receipt ?? null,
              },
            };
          }
          return undefined;
        },
      );

      return {
        messenger,
        emitConfirmed: (overrides = {}) => {
          for (const handler of [...confirmedHandlers]) {
            handler({
              id: 'tx-1',
              status: 'confirmed',
              hash: TX_HASH,
              ...overrides,
            });
          }
        },
        emitFailed: (errorMessage = 'reverted') => {
          for (const handler of [...failedHandlers]) {
            handler({ error: errorMessage, transactionMeta: { id: 'tx-1' } });
          }
        },
        subscribedHandlers: confirmedHandlers,
        addTransactionBatchCalls,
        signPersonalMessageCalls,
        transactionsState,
      };
    }

    const defaultLinkPreparation = {
      tokenAddress: TOKEN_ADDRESS,
      spender: DELEGATION_CONTRACT,
      decimals: 6,
      caipChainId: 'eip155:143' as const,
      context: { signatureMessage: 'siwe-message-from-baanx' },
    };

    function buildLinkController({
      provider,
      messenger,
      withDelegationSettings = true,
      installLinkHooks = true,
      cardHomeData,
    }: {
      provider: jest.Mocked<ICardProvider>;
      messenger: jest.Mocked<CardControllerMessenger>;
      withDelegationSettings?: boolean;
      installLinkHooks?: boolean;
      cardHomeData?: Record<string, unknown>;
    }) {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      Object.assign(provider, {
        capabilities: {
          ...provider.capabilities,
          usesMoneyAccountDelegationSettings: true,
        },
      });
      if (installLinkHooks && !provider.prepareMoneyAccountLink) {
        provider.prepareMoneyAccountLink = jest
          .fn()
          .mockResolvedValue(defaultLinkPreparation);
      }
      if (installLinkHooks && !provider.completeMoneyAccountLink) {
        provider.completeMoneyAccountLink = jest
          .fn()
          .mockResolvedValue(undefined);
      }
      const initialCardHomeData =
        cardHomeData ??
        (withDelegationSettings ? cardHomeDataWithMonadUsdc : null);
      return new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger,
        providers: { baanx: provider },
        state: {
          activeProviderId: 'baanx',
          isAuthenticated: true,
          cardHomeData: initialCardHomeData as unknown as Record<
            string,
            Json
          > | null,
        },
      });
    }

    async function waitFor(
      predicate: () => boolean,
      timeoutMs = 1000,
    ): Promise<void> {
      const deadline = Date.now() + timeoutMs;
      while (!predicate()) {
        if (Date.now() > deadline) {
          throw new Error('waitFor predicate never became true');
        }
        await new Promise<void>((resolve) => {
          setImmediate(resolve);
        });
      }
    }

    const mockGenerateSiwe = jest
      .fn()
      .mockReturnValue('siwe-message-from-baanx');

    it('signs, submits the approval, awaits confirmation, and calls provider.approveFunding', async () => {
      const mockChallenge = jest.fn().mockResolvedValue({
        delegationToken: 'jwt-1',
        nonce: 'nonce-1',
        expiresAt: '2099-01-01',
      });
      const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
      const provider = buildMockProvider({
        fetchDelegationChallenge: mockChallenge,
        approveFunding: mockApproveFunding,
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });
      const fetchCardHomeDataSpy = jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockResolvedValue(undefined);

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      await waitFor(() => handle.addTransactionBatchCalls.length > 0);
      handle.emitConfirmed();

      await linkPromise;

      expect(provider.prepareMoneyAccountLink).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          amountHuman: '2199023255551',
        }),
        mockTokenSet,
      );
      expect(handle.signPersonalMessageCalls).toHaveLength(1);
      expect(handle.signPersonalMessageCalls[0][0]).toMatchObject({
        from: MONEY_ACCOUNT_ADDRESS,
      });
      expect(handle.addTransactionBatchCalls).toHaveLength(1);
      const [batchOptions] = handle.addTransactionBatchCalls[0] as [
        Record<string, unknown>,
      ];
      expect(batchOptions).toMatchObject({
        from: MONEY_ACCOUNT_ADDRESS,
        networkClientId: 'monad-mainnet',
        requireApproval: false,
        disableHook: true,
        disableSequential: true,
        isGasFeeSponsored: true,
      });
      const batchTransactions = (batchOptions as { transactions: unknown[] })
        .transactions;
      expect(batchTransactions).toHaveLength(1);
      expect(batchTransactions[0]).toMatchObject({
        params: { to: TOKEN_ADDRESS, value: '0x0' },
      });
      expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          amountHuman: '2199023255551',
          txHash: TX_HASH,
          sigHash: '0xsig',
          context: expect.objectContaining({
            signatureMessage: 'siwe-message-from-baanx',
          }),
        }),
        mockTokenSet,
      );
      expect(fetchCardHomeDataSpy).toHaveBeenCalledTimes(1);
    });

    it('still resolves when the post-link fetchCardHomeData refresh rejects (linkage already succeeded — refresh errors are swallowed)', async () => {
      const mockChallenge = jest.fn().mockResolvedValue({
        delegationToken: 'jwt-refresh',
        nonce: 'nonce-refresh',
        expiresAt: '2099-01-01',
      });
      const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
      const provider = buildMockProvider({
        fetchDelegationChallenge: mockChallenge,
        approveFunding: mockApproveFunding,
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });
      jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockRejectedValue(new Error('refresh boom'));

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      await waitFor(() => handle.addTransactionBatchCalls.length > 0);
      handle.emitConfirmed();

      await expect(linkPromise).resolves.toBeUndefined();
      expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
    });

    it('subscribes to transactionConfirmed BEFORE submitting the transaction (closes the race)', async () => {
      const mockChallenge = jest.fn().mockResolvedValue({
        delegationToken: 'jwt-race',
        nonce: 'nonce-race',
        expiresAt: '2099-01-01',
      });
      const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
      const provider = buildMockProvider({
        fetchDelegationChallenge: mockChallenge,
        approveFunding: mockApproveFunding,
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      // Wait until the controller has both subscribed AND submitted the
      // addTransaction call. The first `mockApproveFunding` call still hasn't
      // happened because we haven't emitted `confirmed` yet — proving the
      // subscription is live before the confirmation can be observed.
      await waitFor(
        () =>
          handle.subscribedHandlers.length > 0 &&
          handle.addTransactionBatchCalls.length > 0,
      );
      expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();

      handle.emitConfirmed();
      await linkPromise;

      expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
    });

    it('rejects when the approval transaction fails on-chain', async () => {
      const mockChallenge = jest.fn().mockResolvedValue({
        delegationToken: 'jwt-fail',
        nonce: 'nonce-fail',
        expiresAt: '2099-01-01',
      });
      const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
      const provider = buildMockProvider({
        fetchDelegationChallenge: mockChallenge,
        approveFunding: mockApproveFunding,
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });
      const fetchCardHomeDataSpy = jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockResolvedValue(undefined);

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      await waitFor(() => handle.addTransactionBatchCalls.length > 0);
      handle.emitFailed('out of gas');

      await expect(linkPromise).rejects.toThrow('out of gas');
      expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      // Refresh is only triggered on the success path — failed transactions
      // must NOT refresh card home data.
      expect(fetchCardHomeDataSpy).not.toHaveBeenCalled();
    });

    it('refetches home data when persisted delegation settings have no Veda token', async () => {
      const staleSettings = {
        count: 0,
        _links: { self: '/v1/delegation/chain/config' },
        networks: [],
      };
      const provider = buildMockProvider({
        prepareMoneyAccountLink: jest
          .fn()
          .mockResolvedValue(defaultLinkPreparation),
        completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
        getCardHomeData: jest.fn().mockResolvedValue(cardHomeDataWithMonadUsdc),
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
        cardHomeData: {
          ...cardHomeDataWithMonadUsdc,
          delegationSettings: staleSettings,
        },
      });

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      await waitFor(() => handle.addTransactionBatchCalls.length > 0);
      handle.emitConfirmed();
      await linkPromise;

      expect(provider.getCardHomeData).toHaveBeenCalled();
      expect(provider.prepareMoneyAccountLink).toHaveBeenCalledWith(
        expect.objectContaining({
          delegationSettings: cardHomeDataWithMonadUsdc.delegationSettings,
        }),
        mockTokenSet,
      );
    });

    it('does not block an Immersve link when home data has no delegation settings', async () => {
      const provider = buildMockProvider({
        id: CardProviderIds.Immersve,
        prepareMoneyAccountLink: jest.fn().mockResolvedValue({
          ...defaultLinkPreparation,
          context: { fundingSourceId: 'fs-1' },
        }),
        completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
        getCardHomeData: jest
          .fn()
          .mockRejectedValue(new Error('home data down')),
      });

      const handle = buildLinkMessenger();
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      provider.validateTokens.mockReturnValue('valid');
      const controller = new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger: handle.messenger,
        providers: { [CardProviderIds.Immersve]: provider },
        state: {
          activeProviderId: CardProviderIds.Immersve,
          isAuthenticated: true,
          cardHomeData: null,
        },
      });

      const linkPromise = controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '2199023255551',
      });

      await waitFor(() => handle.addTransactionBatchCalls.length > 0);
      expect(provider.getCardHomeData).not.toHaveBeenCalled();
      expect(provider.prepareMoneyAccountLink).toHaveBeenCalledWith(
        expect.objectContaining({ delegationSettings: null }),
        mockTokenSet,
      );

      handle.emitConfirmed();
      await linkPromise;
    });

    it('fails closed when Monad USDC is missing from delegation settings (after refetch)', async () => {
      const provider = buildMockProvider({
        prepareMoneyAccountLink: jest
          .fn()
          .mockRejectedValue(
            new CardProviderError(
              CardProviderErrorCode.Unknown,
              'Money Account Card spending token unavailable',
            ),
          ),
        completeMoneyAccountLink: jest.fn(),
        getCardHomeData: jest.fn().mockResolvedValue({
          ...cardHomeDataWithMonadUsdc,
          delegationSettings: null,
        }),
      });

      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
        withDelegationSettings: false,
      });

      await expect(
        controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        }),
      ).rejects.toThrow('Money Account Card spending token unavailable');
    });

    it('throws when provider lacks prepareMoneyAccountLink or completeMoneyAccountLink', async () => {
      const provider = buildMockProvider({
        prepareMoneyAccountLink: undefined,
        completeMoneyAccountLink: undefined,
      });
      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
        installLinkHooks: false,
      });

      await expect(
        controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        }),
      ).rejects.toThrow(
        'Money account card delegation is not supported for this provider',
      );
    });

    it('fails closed on an invalid Money Account address', async () => {
      const provider = buildMockProvider({
        fetchDelegationChallenge: jest.fn(),
        approveFunding: jest.fn(),
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });
      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });

      await expect(
        controller.linkMoneyAccountCard({
          moneyAccountAddress: 'not-an-address',
          delegationAmountHuman: '2199023255551',
        }),
      ).rejects.toThrow('Invalid Money account address');
    });

    it('fails closed on a missing delegation amount', async () => {
      const provider = buildMockProvider({
        fetchDelegationChallenge: jest.fn(),
        approveFunding: jest.fn(),
        generateCardDelegationSignatureMessage: mockGenerateSiwe,
      });
      const handle = buildLinkMessenger();
      const controller = buildLinkController({
        provider,
        messenger: handle.messenger,
      });

      await expect(
        controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '',
        }),
      ).rejects.toThrow('Delegation amount is required');
    });

    describe('sponsorship pre-flight', () => {
      it('throws CardProviderError without submitting when Monad sponsorship is disabled', async () => {
        const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
        const mockChallenge = jest.fn().mockResolvedValue({
          delegationToken: 'jwt-no-sponsor',
          nonce: 'nonce-1',
          expiresAt: '2099-01-01',
        });
        const provider = buildMockProvider({
          fetchDelegationChallenge: mockChallenge,
          approveFunding: mockApproveFunding,
          generateCardDelegationSignatureMessage: mockGenerateSiwe,
        });

        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const original = mockGasFeesSponsoredMap['0x8f'];
        mockGasFeesSponsoredMap['0x8f'] = false;
        try {
          await expect(
            controller.linkMoneyAccountCard({
              moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
              delegationAmountHuman: '2199023255551',
            }),
          ).rejects.toThrow('Gas sponsorship unavailable for chain 143');
        } finally {
          mockGasFeesSponsoredMap['0x8f'] = original;
        }

        expect(provider.prepareMoneyAccountLink).toHaveBeenCalled();
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(mockChallenge).not.toHaveBeenCalled();
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      it('submits one sponsored approval per missing vault and completes once', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const approvals = [
          {
            vault: 'standard' as const,
            tokenAddress: TOKEN_ADDRESS,
            spender: DELEGATION_CONTRACT,
            decimals: 6,
            caipChainId: 'eip155:143' as const,
          },
          {
            vault: 'premium' as const,
            tokenAddress: premium,
            spender: DELEGATION_CONTRACT,
            decimals: 6,
            caipChainId: 'eip155:143' as const,
          },
        ];
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            context: { fundingSourceId: 'fs-standard' },
            approvals,
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest.fn().mockResolvedValue([
            {
              tokenAddress: TOKEN_ADDRESS,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
            {
              tokenAddress: premium,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
          ]),
        });
        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
          approveBothVaults: true,
          fundedVault: 'standard',
        });

        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed();
        await waitFor(() => handle.addTransactionBatchCalls.length === 2);
        handle.emitConfirmed({ id: 'tx-1', hash: '0xsecond' });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(2);
        for (const call of handle.addTransactionBatchCalls) {
          expect(call[0]).toEqual(
            expect.objectContaining({
              requireApproval: false,
              isGasFeeSponsored: true,
            }),
          );
        }
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            confirmedApprovals: [
              expect.objectContaining({ tokenAddress: TOKEN_ADDRESS }),
              expect.objectContaining({ tokenAddress: premium }),
            ],
          }),
          mockTokenSet,
        );
      });

      describe('when the card was linked before Orange', () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const target = (vault: 'standard' | 'premium') => ({
          vault,
          tokenAddress: vault === 'premium' ? premium : TOKEN_ADDRESS,
          spender: DELEGATION_CONTRACT,
          decimals: 6,
          caipChainId: 'eip155:143' as const,
        });
        const setup = (standardAllowance: string, premiumAllowance: string) => {
          const provider = buildMockProvider({
            prepareMoneyAccountLink: jest.fn().mockResolvedValue({
              ...defaultLinkPreparation,
              context: { linkedCard: true },
              approvals: [target('standard'), target('premium')],
            }),
            completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
            readMoneyAccountApprovalAllowances: jest.fn().mockResolvedValue([
              {
                tokenAddress: TOKEN_ADDRESS,
                spender: DELEGATION_CONTRACT,
                allowance: standardAllowance,
              },
              {
                tokenAddress: premium,
                spender: DELEGATION_CONTRACT,
                allowance: premiumAllowance,
              },
            ]),
          });
          const handle = buildLinkMessenger();
          const controller = buildLinkController({
            provider,
            messenger: handle.messenger,
          });
          const approve = async () =>
            controller.linkMoneyAccountCard({
              moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
              delegationAmountHuman: '2199023255551',
              approveBothVaults: true,
              fundedVault: 'premium',
              linkedCard: true,
            });
          return { provider, handle, approve };
        };

        it.each([
          ['has its standard approval', '100'],
          ['had its standard approval revoked', '0'],
        ])(
          'sends only the premium approval when the card %s',
          async (_label, standardAllowance) => {
            const { handle, approve } = setup(standardAllowance, '0');

            const approval = approve();
            await waitFor(() => handle.addTransactionBatchCalls.length === 1);
            handle.emitConfirmed();
            await approval;

            expect(handle.addTransactionBatchCalls).toHaveLength(1);
            expect(handle.addTransactionBatchCalls[0][0]).toEqual(
              expect.objectContaining({
                requireApproval: false,
                isGasFeeSponsored: true,
                transactions: [
                  expect.objectContaining({
                    params: expect.objectContaining({ to: premium }),
                  }),
                ],
              }),
            );
          },
        );

        it('sends nothing when premium is already approved', async () => {
          const { provider, handle, approve } = setup('100', '100');

          await approve();

          expect(handle.addTransactionBatchCalls).toHaveLength(0);
          expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
        });
      });

      it('does not complete or replay the first approval when the second fails', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: [
              {
                vault: 'standard',
                tokenAddress: TOKEN_ADDRESS,
                spender: DELEGATION_CONTRACT,
                decimals: 6,
                caipChainId: 'eip155:143',
              },
              {
                vault: 'premium',
                tokenAddress: premium,
                spender: DELEGATION_CONTRACT,
                decimals: 6,
                caipChainId: 'eip155:143',
              },
            ],
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest.fn().mockResolvedValue([
            {
              tokenAddress: TOKEN_ADDRESS,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
            {
              tokenAddress: premium,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
          ]),
        });
        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed();
        await waitFor(() => handle.addTransactionBatchCalls.length === 2);
        handle.emitFailed('second reverted');
        await expect(linkPromise).rejects.toThrow('second reverted');
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      it('retries only the vault whose allowance is still zero', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: [
              {
                vault: 'standard',
                tokenAddress: TOKEN_ADDRESS,
                spender: DELEGATION_CONTRACT,
                decimals: 6,
                caipChainId: 'eip155:143',
              },
              {
                vault: 'premium',
                tokenAddress: premium,
                spender: DELEGATION_CONTRACT,
                decimals: 6,
                caipChainId: 'eip155:143',
              },
            ],
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest.fn().mockResolvedValue([
            {
              tokenAddress: TOKEN_ADDRESS,
              spender: DELEGATION_CONTRACT,
              allowance: '1',
            },
            {
              tokenAddress: premium,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
          ]),
        });
        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'premium',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ hash: '0xpremium' });
        await linkPromise;
        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(handle.addTransactionBatchCalls[0]?.[0]).toEqual(
          expect.objectContaining({
            transactions: [
              expect.objectContaining({
                params: expect.objectContaining({ to: premium }),
              }),
            ],
          }),
        );
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            txHash: '0xpremium',
            confirmedApprovals: [
              expect.objectContaining({ tokenAddress: premium }),
            ],
          }),
          mockTokenSet,
        );
      });

      const bothApprovals = (
        premium: string,
      ): {
        vault: 'standard' | 'premium';
        tokenAddress: string;
        spender: string;
        decimals: number;
        caipChainId: 'eip155:143';
      }[] => [
        {
          vault: 'standard' as const,
          tokenAddress: TOKEN_ADDRESS,
          spender: DELEGATION_CONTRACT,
          decimals: 6,
          caipChainId: 'eip155:143' as const,
        },
        {
          vault: 'premium' as const,
          tokenAddress: premium,
          spender: DELEGATION_CONTRACT,
          decimals: 6,
          caipChainId: 'eip155:143' as const,
        },
      ];

      const zeroAllowances = (
        premium: string,
      ): { tokenAddress: string; spender: string; allowance: string }[] => [
        {
          tokenAddress: TOKEN_ADDRESS,
          spender: DELEGATION_CONTRACT,
          allowance: '0',
        },
        {
          tokenAddress: premium,
          spender: DELEGATION_CONTRACT,
          allowance: '0',
        },
      ];

      it('submits again when a confirmed approve is stale and the allowance is zero', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'stale',
              status: 'confirmed',
              hash: '0xstale',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, '0'),
              },
            },
            { id: 'tx-1', batchId: 'batch-1', hash: '0xfresh' },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'standard',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ hash: '0xfresh' });
        await waitFor(() => handle.addTransactionBatchCalls.length === 2);
        handle.emitConfirmed({ hash: '0xfresh' });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(2);
      });

      it('waits for a pending approve of the requested amount', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const requested = toTokenMinimalUnit('10', 6).toString();
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'pending-standard',
              status: 'submitted',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(
                  DELEGATION_CONTRACT,
                  requested,
                ),
              },
            },
            { id: 'tx-1', batchId: 'batch-1', hash: '0xpremium' },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
        });
        await waitFor(() => handle.subscribedHandlers.length === 1);
        handle.emitConfirmed({ id: 'pending-standard', hash: '0xstandard' });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ id: 'tx-1', hash: '0xpremium' });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            confirmedApprovals: expect.arrayContaining([
              expect.objectContaining({ txHash: '0xpremium' }),
            ]),
          }),
          mockTokenSet,
        );
      });

      it('waits for a pending approve nested in a sponsored batch', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const requested = toTokenMinimalUnit('10', 6).toString();
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'pending-batch',
              status: 'submitted',
              chainId: '0x8f',
              txParams: {
                to: MONEY_ACCOUNT_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: '0xdeadbeef',
              },
              nestedTransactions: [
                {
                  to: TOKEN_ADDRESS,
                  data: encodeErc20ApproveCalldata(
                    DELEGATION_CONTRACT,
                    requested,
                  ),
                },
              ],
            },
            { id: 'tx-1', batchId: 'batch-1', hash: '0xpremium' },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
        });
        await waitFor(() => handle.subscribedHandlers.length === 1);
        handle.emitConfirmed({ id: 'pending-batch', hash: '0xstandard' });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ id: 'tx-1', hash: '0xpremium' });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
      });

      it('submits both missing Exodus approvals in one atomic batch', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const amount = toTokenMinimalUnit('10', 6).toString();
        const approvalLog = new ethers.utils.Interface([
          'event Approval(address indexed owner, address indexed spender, uint256 value)',
        ]);
        const logFor = (
          token: string,
        ): { address: string; topics: string[]; data: string } => {
          const encoded = approvalLog.encodeEventLog('Approval', [
            MONEY_ACCOUNT_ADDRESS,
            DELEGATION_CONTRACT,
            amount,
          ]);
          return {
            address: token,
            topics: encoded.topics,
            data: encoded.data,
          };
        };
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvalBatch: 'atomic',
            context: {
              approvalTokens: [
                {
                  currency: 'veda',
                  tokenAddress: TOKEN_ADDRESS,
                  vault: 'standard',
                },
                {
                  currency: 'pvmusd',
                  tokenAddress: premium,
                  vault: 'premium',
                },
              ],
              fundedVault: 'premium',
            },
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          receipt: {
            status: '0x1',
            logs: [logFor(TOKEN_ADDRESS), logFor(premium)],
          },
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const sharedHash = `0x${'ab'.repeat(32)}`;
        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'premium',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ hash: sharedHash });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(handle.addTransactionBatchCalls[0]?.[0]).toEqual(
          expect.objectContaining({
            atomic: true,
            disableSequential: true,
            transactions: [
              expect.objectContaining({
                params: expect.objectContaining({ to: TOKEN_ADDRESS }),
              }),
              expect.objectContaining({
                params: expect.objectContaining({ to: premium }),
              }),
            ],
          }),
        );
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            confirmedApprovals: [
              expect.objectContaining({
                tokenAddress: TOKEN_ADDRESS,
                txHash: sharedHash,
              }),
              expect.objectContaining({
                tokenAddress: premium,
                txHash: sharedHash,
              }),
            ],
          }),
          mockTokenSet,
        );
      });

      const positiveAllowances = (
        premiumAddress: string,
      ): { tokenAddress: string; spender: string; allowance: string }[] => [
        {
          tokenAddress: TOKEN_ADDRESS,
          spender: DELEGATION_CONTRACT,
          allowance: '1000000',
        },
        {
          tokenAddress: premiumAddress,
          spender: DELEGATION_CONTRACT,
          allowance: '1000000',
        },
      ];

      const approvalLogs = (
        premiumAddress: string,
        amount: string,
      ): {
        status: string;
        logs: { address: string; topics: string[]; data: string }[];
      } => {
        const approvalLog = new ethers.utils.Interface([
          'event Approval(address indexed owner, address indexed spender, uint256 value)',
        ]);
        const logFor = (
          token: string,
        ): { address: string; topics: string[]; data: string } => {
          const encoded = approvalLog.encodeEventLog('Approval', [
            MONEY_ACCOUNT_ADDRESS,
            DELEGATION_CONTRACT,
            amount,
          ]);
          return {
            address: token,
            topics: encoded.topics,
            data: encoded.data,
          };
        };
        return {
          status: '0x1',
          logs: [logFor(TOKEN_ADDRESS), logFor(premiumAddress)],
        };
      };

      it('sends the approval again when Exodus has no listing and the hash was not saved', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const amount = toTokenMinimalUnit('10', 6).toString();
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvalBatch: 'atomic',
            context: {
              approvalTokens: [
                {
                  currency: 'veda',
                  tokenAddress: TOKEN_ADDRESS,
                  vault: 'standard',
                },
                {
                  currency: 'pvmusd',
                  tokenAddress: premium,
                  vault: 'premium',
                },
              ],
              fundedVault: 'premium',
            },
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(positiveAllowances(premium)),
          listedMoneyAccountAllowances: jest.fn().mockResolvedValue([]),
        });
        const handle = buildLinkMessenger({
          receipt: approvalLogs(premium, amount),
          transactionsStateOverride: [
            { id: 'tx-1', batchId: 'batch-1' },
            {
              id: 'lost-standard',
              status: 'confirmed',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, amount),
              },
            },
            {
              id: 'lost-premium',
              status: 'confirmed',
              chainId: '0x8f',
              txParams: {
                to: premium,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, amount),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        const sharedHash = `0x${'ab'.repeat(32)}`;
        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'premium',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed({ hash: sharedHash });
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            confirmedApprovals: [
              expect.objectContaining({
                tokenAddress: TOKEN_ADDRESS,
                txHash: sharedHash,
              }),
              expect.objectContaining({
                tokenAddress: premium,
                txHash: sharedHash,
              }),
            ],
          }),
          mockTokenSet,
        );
      });

      it('does not send another approval when Exodus already lists this account', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvalBatch: 'atomic',
            context: { fundedVault: 'premium' },
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(positiveAllowances(premium)),
          listedMoneyAccountAllowances: jest.fn().mockResolvedValue([
            { currency: 'veda', allowance: '1' },
            { currency: 'pvmusd', allowance: '1' },
          ]),
        });
        const handle = buildLinkMessenger({ transactionsStateOverride: [] });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'premium',
        });

        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({ confirmedApprovals: [] }),
          mockTokenSet,
        );
      });

      it('does not submit a second approval when an earlier transaction status is unknown', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const amount = toTokenMinimalUnit('10', 6).toString();
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvalBatch: 'atomic',
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'mystery',
              status: 'unknown',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, amount),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '10',
            approveBothVaults: true,
            fundedVault: 'premium',
          }),
        ).rejects.toThrow(/unresolved/);
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      it('does not submit over a conflicting pending approval', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'pending-revoke',
              status: 'submitted',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, '0'),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '10',
            approveBothVaults: true,
          }),
        ).rejects.toThrow(/conflicts/);
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      const positiveAfterZeroRead = (premium: string): jest.Mock =>
        jest
          .fn()
          .mockResolvedValueOnce([
            {
              tokenAddress: TOKEN_ADDRESS,
              spender: DELEGATION_CONTRACT,
              allowance: '0',
            },
            {
              tokenAddress: premium,
              spender: DELEGATION_CONTRACT,
              allowance: '1',
            },
          ])
          .mockResolvedValue([
            {
              tokenAddress: TOKEN_ADDRESS,
              spender: DELEGATION_CONTRACT,
              allowance: '1',
            },
          ]);

      it('stops when a fresh allowance has no approval in history', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: positiveAfterZeroRead(premium),
        });
        const handle = buildLinkMessenger({ transactionsStateOverride: [] });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '10',
            approveBothVaults: true,
            fundedVault: 'standard',
          }),
        ).rejects.toThrow(/no confirmed hash/);
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      it('stops when a fresh allowance follows a failed approval', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: positiveAfterZeroRead(premium),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'failed-standard',
              status: 'failed',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, '1'),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '10',
            approveBothVaults: true,
            fundedVault: 'standard',
          }),
        ).rejects.toThrow(/no confirmed hash/);
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).not.toHaveBeenCalled();
      });

      it('reuses the confirmed hash when the allowance becomes positive', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: positiveAfterZeroRead(premium),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'confirmed-standard',
              status: 'confirmed',
              hash: '0xconfirmed',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, '1'),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '10',
          approveBothVaults: true,
          fundedVault: 'standard',
        });

        expect(handle.addTransactionBatchCalls).toHaveLength(0);
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledWith(
          expect.objectContaining({
            txHash: '0xconfirmed',
            confirmedApprovals: [
              expect.objectContaining({
                tokenAddress: TOKEN_ADDRESS,
                txHash: '0xconfirmed',
              }),
            ],
          }),
          mockTokenSet,
        );
      });

      it('does not treat an unresolved confirmation as a finished approval', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances: jest
            .fn()
            .mockResolvedValue(zeroAllowances(premium)),
        });
        const handle = buildLinkMessenger({
          transactionsStateOverride: [
            {
              id: 'unhashed',
              status: 'confirmed',
              chainId: '0x8f',
              txParams: {
                to: TOKEN_ADDRESS,
                from: MONEY_ACCOUNT_ADDRESS,
                data: encodeErc20ApproveCalldata(DELEGATION_CONTRACT, '1'),
              },
            },
          ],
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '10',
            approveBothVaults: true,
          }),
        ).rejects.toThrow(/unresolved/);
        expect(handle.addTransactionBatchCalls).toHaveLength(0);
      });

      it('keeps a revoke on the single-token path', async () => {
        const premium = '0x0000000000000000000000000000000000000333';
        const readMoneyAccountApprovalAllowances = jest
          .fn()
          .mockResolvedValue(zeroAllowances(premium));
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            approvals: bothApprovals(premium),
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
          readMoneyAccountApprovalAllowances,
        });
        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '0',
          approveBothVaults: true,
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 1);
        handle.emitConfirmed();
        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(readMoneyAccountApprovalAllowances).not.toHaveBeenCalled();
        expect(handle.addTransactionBatchCalls[0]?.[0]).toEqual(
          expect.objectContaining({
            transactions: [
              expect.objectContaining({
                params: expect.objectContaining({
                  to: defaultLinkPreparation.tokenAddress,
                }),
              }),
            ],
          }),
        );
      });

      it('submits the approve on the prepared chain when that chain is sponsored', async () => {
        const provider = buildMockProvider({
          prepareMoneyAccountLink: jest.fn().mockResolvedValue({
            ...defaultLinkPreparation,
            caipChainId: 'eip155:8453',
          }),
          completeMoneyAccountLink: jest.fn().mockResolvedValue(undefined),
        });
        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const originalMonad = mockGasFeesSponsoredMap['0x8f'];
        mockGasFeesSponsoredMap['0x8f'] = false;
        mockGasFeesSponsoredMap['0x2105'] = true;
        try {
          const linkPromise = controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '2199023255551',
          });
          await waitFor(() => handle.addTransactionBatchCalls.length > 0);
          handle.emitConfirmed();
          await linkPromise;
        } finally {
          mockGasFeesSponsoredMap['0x8f'] = originalMonad;
          delete mockGasFeesSponsoredMap['0x2105'];
        }

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        expect(handle.messenger.call).toHaveBeenCalledWith(
          'NetworkController:findNetworkClientIdByChainId',
          '0x2105',
        );
      });

      it('submits the approve via addTransactionBatch and lets Delegation7702PublishHook attach the upgrade authorization', async () => {
        const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
        const mockChallenge = jest.fn().mockResolvedValue({
          delegationToken: 'jwt-publish-hook',
          nonce: 'nonce-1',
          expiresAt: '2099-01-01',
        });
        const provider = buildMockProvider({
          fetchDelegationChallenge: mockChallenge,
          approveFunding: mockApproveFunding,
          generateCardDelegationSignatureMessage: mockGenerateSiwe,
        });

        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();

        await linkPromise;

        expect(handle.addTransactionBatchCalls).toHaveLength(1);
        const [batchOptions] = handle.addTransactionBatchCalls[0] as [
          Record<string, unknown>,
        ];
        expect(batchOptions).toMatchObject({
          isGasFeeSponsored: true,
          requireApproval: false,
          disableHook: true,
          disableSequential: true,
        });
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
      });
    });

    describe('#findInnerTxForBatch', () => {
      it('resolves on the first state read when the inner tx is already present', async () => {
        const mockApproveFunding = jest.fn().mockResolvedValue(undefined);
        const provider = buildMockProvider({
          fetchDelegationChallenge: jest.fn().mockResolvedValue({
            delegationToken: 'jwt-1',
            nonce: 'nonce-1',
            expiresAt: '2099-01-01',
          }),
          approveFunding: mockApproveFunding,
          generateCardDelegationSignatureMessage: mockGenerateSiwe,
        });

        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        jest
          .spyOn(controller, 'fetchCardHomeData')
          .mockResolvedValue(undefined);

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });

        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();
        await expect(linkPromise).resolves.toBeUndefined();
        expect(provider.completeMoneyAccountLink).toHaveBeenCalledTimes(1);
      });

      it('retries the state read until the inner tx appears', async () => {
        const initialState: { id: string; batchId?: string; hash?: string }[] =
          [];
        const provider = buildMockProvider({
          fetchDelegationChallenge: jest.fn().mockResolvedValue({
            delegationToken: 'jwt-retry',
            nonce: 'nonce-retry',
            expiresAt: '2099-01-01',
          }),
          approveFunding: jest.fn().mockResolvedValue(undefined),
          generateCardDelegationSignatureMessage: mockGenerateSiwe,
        });

        const handle = buildLinkMessenger({
          transactionsStateOverride: initialState,
        });
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        jest
          .spyOn(controller, 'fetchCardHomeData')
          .mockResolvedValue(undefined);

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });

        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        initialState.push({ id: 'tx-1', batchId: 'batch-1', hash: TX_HASH });

        await new Promise((resolve) => setTimeout(resolve, 60));
        handle.emitConfirmed();
        await expect(linkPromise).resolves.toBeUndefined();
      });
    });

    describe('singleflight', () => {
      const buildHangingController = () => {
        let resolveApproveFunding!: () => void;
        let rejectApproveFunding!: (reason: unknown) => void;
        const approveFundingGate = new Promise<void>((resolve, reject) => {
          resolveApproveFunding = resolve;
          rejectApproveFunding = reject;
        });
        const mockApproveFunding = jest
          .fn()
          .mockImplementation(() => approveFundingGate);
        const mockChallenge = jest
          .fn()
          .mockResolvedValue(defaultLinkPreparation);
        const provider = buildMockProvider({
          prepareMoneyAccountLink: mockChallenge,
          completeMoneyAccountLink: mockApproveFunding,
        });

        const handle = buildLinkMessenger();
        const controller = buildLinkController({
          provider,
          messenger: handle.messenger,
        });
        jest
          .spyOn(controller, 'fetchCardHomeData')
          .mockResolvedValue(undefined);

        return {
          controller,
          handle,
          provider,
          mockApproveFunding,
          mockChallenge,
          resolveApproveFunding,
          rejectApproveFunding,
        };
      };

      it('reports false before any linkage and true while a linkage is in flight', async () => {
        const { controller, handle, resolveApproveFunding } =
          buildHangingController();

        expect(controller.isLinkageInProgress()).toBe(false);

        const linkPromise = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });

        // Let the async prefix run up to where `approveFunding` is awaited.
        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();
        await waitFor(() => controller.isLinkageInProgress() === true);

        expect(controller.isLinkageInProgress()).toBe(true);
        expect(controller.state.moneyAccountCardLinkInProgress).toBe(true);

        resolveApproveFunding();
        await linkPromise;

        expect(controller.isLinkageInProgress()).toBe(false);
      });

      it('rejects a concurrent linkMoneyAccountCard call with CardLinkageInProgressError without doing any provider/messenger work', async () => {
        const {
          controller,
          handle,
          mockApproveFunding,
          mockChallenge,
          resolveApproveFunding,
        } = buildHangingController();

        const firstCall = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });

        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();
        await waitFor(() => mockApproveFunding.mock.calls.length === 1);

        const callsBefore = {
          challenge: mockChallenge.mock.calls.length,
          approveFunding: mockApproveFunding.mock.calls.length,
          signPersonalMessage: handle.signPersonalMessageCalls.length,
          addTransaction: handle.addTransactionBatchCalls.length,
        };

        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
            delegationAmountHuman: '2199023255551',
          }),
        ).rejects.toBeInstanceOf(CardLinkageInProgressError);

        // The second call must NOT have touched signing, transaction
        // submission, or the provider's funding endpoint.
        expect(mockChallenge.mock.calls.length).toBe(callsBefore.challenge);
        expect(mockApproveFunding.mock.calls.length).toBe(
          callsBefore.approveFunding,
        );
        expect(handle.signPersonalMessageCalls.length).toBe(
          callsBefore.signPersonalMessage,
        );
        expect(handle.addTransactionBatchCalls.length).toBe(
          callsBefore.addTransaction,
        );

        // The first call still has to finish cleanly so the flag clears.
        resolveApproveFunding();
        await firstCall;
        expect(controller.isLinkageInProgress()).toBe(false);
      });

      it('clears the in-flight flag after a successful linkage so subsequent calls succeed', async () => {
        const {
          controller,
          handle,
          mockApproveFunding,
          resolveApproveFunding,
        } = buildHangingController();

        const firstCall = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();
        await waitFor(() => mockApproveFunding.mock.calls.length === 1);
        resolveApproveFunding();
        await firstCall;

        expect(controller.isLinkageInProgress()).toBe(false);

        const secondCall = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length === 2);
        handle.emitConfirmed();
        await waitFor(() => mockApproveFunding.mock.calls.length === 2);
        await secondCall;
      });

      it('clears the in-flight flag after a failed linkage so subsequent calls succeed', async () => {
        const { controller, handle, mockApproveFunding, rejectApproveFunding } =
          buildHangingController();

        const firstCall = controller.linkMoneyAccountCard({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          delegationAmountHuman: '2199023255551',
        });
        await waitFor(() => handle.addTransactionBatchCalls.length > 0);
        handle.emitConfirmed();
        await waitFor(() => mockApproveFunding.mock.calls.length === 1);

        rejectApproveFunding(new Error('post-approval refused'));
        await expect(firstCall).rejects.toThrow('post-approval refused');

        expect(controller.isLinkageInProgress()).toBe(false);

        // A subsequent call is NOT blocked by the previous failure.
        await expect(
          controller.linkMoneyAccountCard({
            moneyAccountAddress: 'not-an-address',
            delegationAmountHuman: '2199023255551',
          }),
        ).rejects.toThrow('Invalid Money account address');
        // And the flag is cleared again after the synchronous throw.
        expect(controller.isLinkageInProgress()).toBe(false);
      });
    });
  });

  describe('generateCardDelegationSignatureMessage', () => {
    it('delegates to the provider', () => {
      const provider = buildMockProvider({
        generateCardDelegationSignatureMessage: jest
          .fn()
          .mockReturnValue('siwe-out'),
      });
      const { controller } = buildAuthenticatedController(provider);

      const message = controller.generateCardDelegationSignatureMessage({
        network: 'monad',
        address: '0xabc',
        nonce: 'n',
      });

      expect(message).toBe('siwe-out');
      expect(
        provider.generateCardDelegationSignatureMessage,
      ).toHaveBeenCalledWith({
        network: 'monad',
        address: '0xabc',
        nonce: 'n',
      });
    });

    it('throws when provider does not support generateCardDelegationSignatureMessage', () => {
      const provider = buildMockProvider({
        generateCardDelegationSignatureMessage: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      expect(() =>
        controller.generateCardDelegationSignatureMessage({
          network: 'monad',
          address: '0xabc',
          nonce: 'n',
        }),
      ).toThrow('Card delegation signature message not supported');
    });
  });

  describe('createGoogleWalletProvisioningRequest', () => {
    it('delegates to provider', async () => {
      const mockCreate = jest
        .fn()
        .mockResolvedValue({ opaquePaymentCard: 'opaque' });
      const provider = buildMockProvider({
        createGoogleWalletProvisioningRequest: mockCreate,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.createGoogleWalletProvisioningRequest();
      expect(result).toStrictEqual({ opaquePaymentCard: 'opaque' });
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({
        createGoogleWalletProvisioningRequest: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.createGoogleWalletProvisioningRequest(),
      ).rejects.toThrow('Google Wallet provisioning not supported');
    });
  });

  describe('createApplePayProvisioningRequest', () => {
    it('delegates to provider', async () => {
      const mockCreate = jest.fn().mockResolvedValue({
        encryptedPassData: 'enc',
        activationData: 'act',
        ephemeralPublicKey: 'epk',
      });
      const provider = buildMockProvider({
        createApplePayProvisioningRequest: mockCreate,
      });
      const { controller } = buildAuthenticatedController(provider);

      const params = {
        nonce: 'n',
        nonceSignature: 'ns',
        certificates: ['leaf', 'inter'],
      };
      const result = await controller.createApplePayProvisioningRequest(params);
      expect(mockCreate).toHaveBeenCalledWith(params, expect.anything());
      expect(result.encryptedPassData).toBe('enc');
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({
        createApplePayProvisioningRequest: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.createApplePayProvisioningRequest({
          nonce: 'n',
          nonceSignature: 'ns',
          certificates: ['l', 'i'],
        }),
      ).rejects.toThrow('Apple Pay provisioning not supported');
    });
  });

  describe('getCashbackWallet', () => {
    it('delegates to provider', async () => {
      const wallet = { id: 'w1', balance: '10', currency: 'musd' };
      const mockGet = jest.fn().mockResolvedValue(wallet);
      const provider = buildMockProvider({ getCashbackWallet: mockGet });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCashbackWallet();
      expect(result).toStrictEqual(wallet);
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({ getCashbackWallet: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCashbackWallet()).rejects.toThrow(
        'Cashback not supported',
      );
    });
  });

  describe('getUserDetails', () => {
    it('delegates to provider', async () => {
      const user = {
        id: 'u1',
        email: 'migrating@example.com',
        phoneNumber: '7581572277',
        phoneCountryCode: '+44',
      };
      const mockGet = jest.fn().mockResolvedValue(user);
      const provider = buildMockProvider({ getUserDetails: mockGet });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getUserDetails();

      expect(result).toStrictEqual(user);
      expect(mockGet).toHaveBeenCalledWith(mockTokenSet);
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({ getUserDetails: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getUserDetails()).rejects.toThrow(
        'User details not supported',
      );
    });
  });

  describe('getCashbackWithdrawEstimation', () => {
    it('delegates to provider', async () => {
      const est = { estimatedAmount: '5', fee: '0.1' };
      const mockGet = jest.fn().mockResolvedValue(est);
      const provider = buildMockProvider({
        getCashbackWithdrawEstimation: mockGet,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCashbackWithdrawEstimation();
      expect(result).toStrictEqual(est);
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({
        getCashbackWithdrawEstimation: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCashbackWithdrawEstimation()).rejects.toThrow(
        'Cashback not supported',
      );
    });
  });

  describe('withdrawCashback', () => {
    it('submits, monitors receipt, and refreshes card home', async () => {
      const resp = { txHash: '0x123' };
      const mockWithdraw = jest.fn().mockResolvedValue(resp);
      const mockEstimation = jest.fn().mockResolvedValue({
        wei: '1',
        eth: '0.001',
        price: '0.5',
        network: 'linea',
      });
      const provider = buildMockProvider({
        withdrawCashback: mockWithdraw,
        getCashbackWithdrawEstimation: mockEstimation,
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      const providerRequest = jest.fn().mockResolvedValue({ status: '0x1' });
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'AccountsController:getState') {
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  address: '0xabc',
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        }
        if (action === 'NetworkController:findNetworkClientIdByChainId') {
          return 'linea-client';
        }
        if (action === 'NetworkController:getNetworkClientById') {
          return { provider: { request: providerRequest } };
        }
        return undefined;
      });
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      const result = await controller.withdrawCashback({ amount: '5' });

      expect(result).toStrictEqual(resp);
      expect(mockEstimation).toHaveBeenCalled();
      expect(mockWithdraw).toHaveBeenCalledWith({ amount: '5' }, mockTokenSet);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        mode: 'cashback',
        status: 'success',
        txHash: '0x123',
      });
      expect(controller.fetchCardHomeData).toHaveBeenCalledWith({
        force: true,
      });
    });

    it('caps excess-precision amounts before submitting to the provider', async () => {
      const mockWithdraw = jest.fn().mockResolvedValue({ txHash: '0xcap' });
      const provider = buildMockProvider({
        withdrawCashback: mockWithdraw,
        getCashbackWithdrawEstimation: jest.fn().mockResolvedValue({
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        }),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      await controller.withdrawCashback({ amount: '17.96660759' });

      expect(mockWithdraw).toHaveBeenCalledWith(
        { amount: '17.9666' },
        mockTokenSet,
      );
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({
        withdrawCashback: undefined,
        getCashbackWithdrawEstimation: jest.fn().mockResolvedValue({
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        }),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'AccountsController:getState') {
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  address: '0xabc',
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        }
        return undefined;
      });

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toThrow('Cashback withdrawal not supported');
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'submit_failed' },
      });
    });

    it('fails with no_polling_chain when estimation network is unknown', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn(),
        getCashbackWithdrawEstimation: jest.fn().mockResolvedValue({
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'unknown-network',
        }),
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toThrow('Unable to resolve withdrawal network for monitoring');
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'no_polling_chain' },
      });
      expect(provider.withdrawCashback).not.toHaveBeenCalled();
    });

    it('rejects concurrent withdrawals', async () => {
      let resolveEstimation!: (value: unknown) => void;
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xabc' }),
        getCashbackWithdrawEstimation: jest.fn().mockReturnValue(
          new Promise((resolve) => {
            resolveEstimation = resolve;
          }),
        ),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      const providerRequest = jest.fn().mockResolvedValue({ status: '0x1' });
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'AccountsController:getState') {
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  address: '0xabc',
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        }
        if (action === 'NetworkController:findNetworkClientIdByChainId') {
          return 'linea-client';
        }
        if (action === 'NetworkController:getNetworkClientById') {
          return { provider: { request: providerRequest } };
        }
        return undefined;
      });
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      const first = controller.withdrawCashback({ amount: '5' });
      await expect(
        controller.withdrawCashback({ amount: '1' }),
      ).rejects.toBeInstanceOf(CardRedeemWithdrawalInProgressError);

      resolveEstimation({
        wei: '1',
        eth: '0.001',
        price: '0.5',
        network: 'linea',
      });
      await first;
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'success',
      });
      // Success is a terminal lock for the mounted UI only — a later submit
      // clears it and starts a new withdrawal.
      await expect(
        controller.withdrawCashback({ amount: '1' }),
      ).resolves.toEqual({ txHash: '0xabc' });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'success',
      });
    });

    it('abandons monitoring and leaves state cleared when the session ends mid-withdrawal', async () => {
      let resolveSubmit!: (value: unknown) => void;
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockReturnValue(
          new Promise((resolve) => {
            resolveSubmit = resolve;
          }),
        ),
        getCashbackWithdrawEstimation: jest.fn().mockResolvedValue({
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        }),
      });
      provider.logout.mockResolvedValue(undefined);
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      mockTokenStore.remove.mockResolvedValue(true);
      const { controller, messenger } = buildAuthenticatedController(provider);
      const providerRequest = jest.fn().mockResolvedValue(null);
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'AccountsController:getState') {
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  address: '0xabc',
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        }
        if (action === 'NetworkController:findNetworkClientIdByChainId') {
          return 'linea-client';
        }
        if (action === 'NetworkController:getNetworkClientById') {
          return { provider: { request: providerRequest } };
        }
        return undefined;
      });
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      const withdrawal = controller.withdrawCashback({ amount: '5' });
      withdrawal.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));

      await controller.logout();
      resolveSubmit({ txHash: '0xabc' });

      await expect(withdrawal).rejects.toMatchObject({
        name: 'ExternalTransactionMonitorCancelledError',
      });
      expect(controller.state.redeemWithdrawal).toBeNull();
      expect(providerRequest).not.toHaveBeenCalled();
      expect(controller.fetchCardHomeData).not.toHaveBeenCalledWith({
        force: true,
      });
    });

    it.each([
      ['50', '10-100'],
      ['250', '100-1000'],
      ['1500', '1000+'],
    ])(
      'logs amount bucket %s as %s on successful submit',
      async (amount, expectedBucket) => {
        const provider = buildMockProvider({
          withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xabc' }),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        });
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(messenger);
        jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();
        jest.mocked(Logger.log).mockClear();

        await controller.withdrawCashback({ amount });

        expect(Logger.log).toHaveBeenCalledWith(
          'Card redeem withdraw submitted',
          expect.objectContaining({
            amountBucket: expectedBucket,
          }),
        );
      },
    );

    it('fails with network reason when provider returns a network error', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            new CardProviderError(CardProviderErrorCode.Network, 'offline', 0),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Network });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'network', code: CardProviderErrorCode.Network },
      });
    });

    it('fails with server_error when provider returns a server error', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            new CardProviderError(
              CardProviderErrorCode.ServerError,
              'boom',
              503,
            ),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.ServerError });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: {
          reason: 'server_error',
          code: CardProviderErrorCode.ServerError,
          statusCode: 503,
        },
      });
    });

    it('classifies CardApiError 5xx submit failures as server_error', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            new CardApiError(
              502,
              '/v1/wallet/reward/withdraw',
              '{"errorCode":"upstream"}',
            ),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toBeInstanceOf(CardApiError);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: {
          reason: 'server_error',
          code: 'upstream',
          statusCode: 502,
        },
      });
    });

    it('classifies CardApiError status 0 submit failures as network', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            new CardApiError(0, '/v1/wallet/reward/withdraw', ''),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toBeInstanceOf(CardApiError);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        error: { reason: 'network', statusCode: 0 },
      });
    });

    it('classifies CardApiError 4xx submit failures as submit_failed', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            new CardApiError(400, '/v1/wallet/reward/withdraw', ''),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toBeInstanceOf(CardApiError);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        error: { reason: 'submit_failed', statusCode: 400 },
      });
    });

    it('classifies unknown submit errors as unknown', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(
            Object.assign(new Error('boom'), { name: 'WeirdError' }),
          ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toMatchObject({ name: 'WeirdError' });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        error: { reason: 'unknown', code: 'WeirdError' },
      });
    });

    it('classifies in-progress submit errors as in_progress', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest
          .fn()
          .mockRejectedValue(new CardRedeemWithdrawalInProgressError()),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toBeInstanceOf(CardRedeemWithdrawalInProgressError);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        error: { reason: 'in_progress' },
      });
    });

    it('fails with tx_reverted when the receipt status is 0', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xrev' }),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(
        messenger,
        jest.fn().mockResolvedValue({ status: '0x0' }),
      );

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toMatchObject({ name: 'ExternalTransactionRevertedError' });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'tx_reverted' },
      });
    });

    it('fails with tx_timeout when receipt polling times out', async () => {
      jest.useFakeTimers();
      try {
        const provider = buildMockProvider({
          withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xtime' }),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        });
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(
          messenger,
          jest.fn().mockReturnValue(new Promise(() => undefined)),
        );

        const withdrawal = controller.withdrawCashback({ amount: '5' });
        withdrawal.catch(() => undefined);
        await jest.advanceTimersByTimeAsync(3 * 60 * 1000 + 1000);

        await expect(withdrawal).rejects.toMatchObject({
          name: 'ExternalTransactionReceiptTimeoutError',
        });
        expect(controller.state.redeemWithdrawal).toMatchObject({
          status: 'failed',
          error: { reason: 'tx_timeout' },
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('fails monitoring when no network provider is available', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xnop' }),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger, jest.fn(), {
        missingProvider: true,
      });

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Network });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'network' },
      });
    });

    it('logs refresh failures after a successful withdraw without failing the withdraw', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xok' }),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockRejectedValue(new Error('refresh failed'));
      jest.mocked(Logger.error).mockClear();

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).resolves.toEqual({ txHash: '0xok' });
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'success',
      });

      await Promise.resolve();
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              step: 'post_withdraw_refresh',
            }),
          }),
        }),
      );
    });
    it('clears the cashback claim', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xclaim' }),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      await controller.withdrawRedeemable({
        mode: 'cashback',
        amount: '10.5',
        moneyAccountAddress: '0xMoneyAccount',
      });

      expect(controller.state.cashbackClaim).toMatchObject({
        status: 'pending',
        amount: '10.5',
        moneyAddress: '0xMoneyAccount',
        txHash: '0xclaim',
      });

      controller.clearCashbackClaim();

      expect(controller.state.cashbackClaim).toBeNull();
    });

    it('marks the cashback claim failed when the provider rejects', async () => {
      const provider = buildMockProvider({
        withdrawCashback: undefined,
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(
        controller.withdrawRedeemable({
          mode: 'cashback',
          amount: '10.5',
          moneyAccountAddress: '0xMoneyAccount',
        }),
      ).rejects.toThrow('Cashback withdrawal not supported');

      expect(controller.state.cashbackClaim).toMatchObject({
        status: 'failed',
        amount: '10.5',
        moneyAddress: '0xMoneyAccount',
      });
    });

    it('does not record a cashback claim for a credit withdrawal', async () => {
      const provider = buildMockProvider({
        withdrawCredit: jest.fn().mockResolvedValue({ txHash: '0xcredit' }),
        getCreditWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      await controller.withdrawRedeemable({
        mode: 'credit',
        amount: '5',
        moneyAccountAddress: '0xMoneyAccount',
      });

      expect(controller.state.cashbackClaim).toBeNull();
    });

    it('does not record a cashback claim without a Money account address', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xexternal' }),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      await controller.withdrawRedeemable({
        mode: 'cashback',
        amount: '5',
      });

      expect(controller.state.cashbackClaim).toBeNull();
    });
  });

  describe('getCreditWallet', () => {
    it('delegates to provider', async () => {
      const wallet = {
        id: 'w1',
        balance: '10',
        currency: 'usdc',
        isWithdrawable: true,
        type: 'credit',
      };
      const mockGet = jest.fn().mockResolvedValue(wallet);
      const provider = buildMockProvider({ getCreditWallet: mockGet });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCreditWallet();
      expect(result).toStrictEqual(wallet);
    });

    it('throws when unsupported', async () => {
      const provider = buildMockProvider({ getCreditWallet: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCreditWallet()).rejects.toThrow(
        'Credit not supported',
      );
    });
  });

  describe('withdrawCredit', () => {
    it('submits, monitors receipt, and refreshes card home', async () => {
      const resp = { txHash: '0xcredit' };
      const mockWithdraw = jest.fn().mockResolvedValue(resp);
      const provider = buildMockProvider({
        withdrawCredit: mockWithdraw,
        getCreditWithdrawEstimation: jest.fn().mockResolvedValue({
          wei: '1',
          eth: '0.001',
          price: '0.5',
          network: 'linea',
        }),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      const providerRequest = jest.fn().mockResolvedValue({ status: '0x1' });
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'AccountsController:getState') {
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  address: '0xabc',
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        }
        if (action === 'NetworkController:findNetworkClientIdByChainId') {
          return 'linea-client';
        }
        if (action === 'NetworkController:getNetworkClientById') {
          return { provider: { request: providerRequest } };
        }
        return undefined;
      });
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      const result = await controller.withdrawCredit({ amount: '3' });

      expect(result).toStrictEqual(resp);
      expect(controller.state.redeemWithdrawal).toMatchObject({
        mode: 'credit',
        status: 'success',
        txHash: '0xcredit',
      });
    });

    it('logs and rethrows getCreditWithdrawEstimation failures', async () => {
      const provider = buildMockProvider({
        getCreditWithdrawEstimation: jest
          .fn()
          .mockRejectedValue(
            new CardApiError(
              500,
              '/v1/wallet/credit/withdraw-estimation',
              '{"errorCode":"est_down"}',
            ),
          ),
      });
      const { controller } = buildAuthenticatedController(provider);
      jest.mocked(Logger.error).mockClear();

      await expect(
        controller.getCreditWithdrawEstimation(),
      ).rejects.toBeInstanceOf(CardApiError);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'getCreditWithdrawEstimation',
              step: 'estimation',
              code: 'est_down',
              statusCode: 500,
            }),
          }),
        }),
      );
    });

    it('logs credit submit failures via #submitCreditWithdraw', async () => {
      const provider = buildMockProvider({
        withdrawCredit: jest
          .fn()
          .mockRejectedValue(
            new CardProviderError(
              CardProviderErrorCode.Unknown,
              'credit submit failed',
            ),
          ),
        getCreditWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.mocked(Logger.error).mockClear();

      await expect(
        controller.withdrawCredit({ amount: '3' }),
      ).rejects.toMatchObject({ message: 'credit submit failed' });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'withdrawCredit',
              step: 'submit',
            }),
          }),
        }),
      );
      expect(controller.state.redeemWithdrawal).toMatchObject({
        mode: 'credit',
        status: 'failed',
        error: { reason: 'submit_failed' },
      });
    });

    it('throws when credit withdrawal is unsupported', async () => {
      const provider = buildMockProvider({
        withdrawCredit: undefined,
        getCreditWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);

      await expect(controller.withdrawCredit({ amount: '3' })).rejects.toThrow(
        'Credit withdrawal not supported',
      );
      expect(controller.state.redeemWithdrawal).toMatchObject({
        status: 'failed',
        error: { reason: 'submit_failed' },
      });
    });
  });

  describe('redeem funnel analytics', () => {
    // Literals, not `MetaMetricsEvents`: these strings are the wire contract
    // for the dashboards, so a rename must fail the test.
    const STARTED = 'Card Redeem Process Started';
    const COMPLETED = 'Card Redeem Process Completed';
    const FAILED = 'Card Redeem Process Failed';

    // The parent suite only restores spies, so counts leak without this.
    beforeEach(() => {
      mockTrackAnalyticsEvent.mockClear();
    });

    const emitsOf = (name: string) =>
      mockTrackAnalyticsEvent.mock.calls
        .map(([event]) => event as { name: string; properties: unknown })
        .filter((event) => event.name === name);

    it.each([
      {
        mode: 'cashback' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCashback({ amount: '5' }),
        providerOverrides: {
          withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xok' }),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
        amountBucket: '1-10',
      },
      {
        mode: 'credit' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCredit({ amount: '250' }),
        providerOverrides: {
          withdrawCredit: jest.fn().mockResolvedValue({ txHash: '0xok' }),
          getCreditWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
        amountBucket: '100-1000',
      },
    ])(
      'emits started then completed for a successful $mode redeem',
      async ({ mode, withdraw, providerOverrides, amountBucket }) => {
        const provider = buildMockProvider(providerOverrides);
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(messenger);
        jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

        await withdraw(controller);

        expect(emitsOf(STARTED)).toHaveLength(1);
        expect(emitsOf(STARTED)[0].properties).toStrictEqual({
          provider: 'baanx',
          mode,
          amount_bucket: amountBucket,
        });
        expect(emitsOf(COMPLETED)).toHaveLength(1);
        expect(emitsOf(COMPLETED)[0].properties).toMatchObject({
          provider: 'baanx',
          mode,
          amount_bucket: amountBucket,
          chain_id: '0xe708',
          duration_ms: expect.any(Number),
        });
        expect(emitsOf(FAILED)).toHaveLength(0);
      },
    );

    it.each([
      {
        mode: 'cashback' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCashback({ amount: '5' }),
        estimationKey: 'getCashbackWithdrawEstimation' as const,
        submitKey: 'withdrawCashback' as const,
      },
      {
        mode: 'credit' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCredit({ amount: '5' }),
        estimationKey: 'getCreditWithdrawEstimation' as const,
        submitKey: 'withdrawCredit' as const,
      },
    ])(
      'reports an estimation-stage failure for $mode',
      async ({ mode, withdraw, estimationKey, submitKey }) => {
        const provider = buildMockProvider({
          [estimationKey]: jest
            .fn()
            .mockRejectedValue(
              new CardApiError(503, '/withdraw-estimation', 'down'),
            ),
          [submitKey]: jest.fn(),
        });
        const { controller } = buildAuthenticatedController(provider);

        await expect(withdraw(controller)).rejects.toBeInstanceOf(CardApiError);

        expect(emitsOf(FAILED)).toHaveLength(1);
        expect(emitsOf(FAILED)[0].properties).toMatchObject({
          provider: 'baanx',
          mode,
          stage: 'estimation',
          reason: 'server_error',
          status_code: 503,
          chain_id: null,
          error_name: 'CardApiError',
        });
        expect(emitsOf(COMPLETED)).toHaveLength(0);
      },
    );

    it.each([
      {
        mode: 'cashback' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCashback({ amount: '5' }),
        providerOverrides: {
          withdrawCashback: jest
            .fn()
            .mockRejectedValue(
              new CardProviderError(
                CardProviderErrorCode.Network,
                'offline',
                0,
              ),
            ),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
      },
      {
        mode: 'credit' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCredit({ amount: '5' }),
        providerOverrides: {
          withdrawCredit: jest
            .fn()
            .mockRejectedValue(
              new CardProviderError(
                CardProviderErrorCode.Network,
                'offline',
                0,
              ),
            ),
          getCreditWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
      },
    ])(
      'reports a submit-stage failure for $mode with the resolved chain',
      async ({ mode, withdraw, providerOverrides }) => {
        const provider = buildMockProvider(providerOverrides);
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(messenger);

        await expect(withdraw(controller)).rejects.toMatchObject({
          message: 'offline',
        });

        expect(emitsOf(FAILED)).toHaveLength(1);
        expect(emitsOf(FAILED)[0].properties).toMatchObject({
          mode,
          stage: 'submit',
          reason: 'network',
          error_code: CardProviderErrorCode.Network,
          chain_id: '0xe708',
        });
      },
    );

    it.each([
      {
        mode: 'cashback' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCashback({ amount: '5' }),
        providerOverrides: {
          withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xrev' }),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
      },
      {
        mode: 'credit' as const,
        withdraw: (controller: CardController) =>
          controller.withdrawCredit({ amount: '5' }),
        providerOverrides: {
          withdrawCredit: jest.fn().mockResolvedValue({ txHash: '0xrev' }),
          getCreditWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        },
      },
    ])(
      'reports an on-chain revert for $mode',
      async ({ mode, withdraw, providerOverrides }) => {
        const provider = buildMockProvider(providerOverrides);
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(
          messenger,
          jest.fn().mockResolvedValue({ status: '0x0' }),
        );

        await expect(withdraw(controller)).rejects.toMatchObject({
          name: 'ExternalTransactionRevertedError',
        });

        expect(emitsOf(FAILED)).toHaveLength(1);
        expect(emitsOf(FAILED)[0].properties).toMatchObject({
          mode,
          stage: 'on_chain',
          reason: 'tx_reverted',
          chain_id: '0xe708',
          error_name: 'ExternalTransactionRevertedError',
        });
      },
    );

    it('reports an on-chain timeout with the polling chain', async () => {
      jest.useFakeTimers();
      try {
        const provider = buildMockProvider({
          withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xtime' }),
          getCashbackWithdrawEstimation: jest
            .fn()
            .mockResolvedValue(lineaEstimation),
        });
        const { controller, messenger } =
          buildAuthenticatedController(provider);
        wireRedeemNetworkMessenger(
          messenger,
          jest.fn().mockReturnValue(new Promise(() => undefined)),
        );

        const withdrawal = controller.withdrawCashback({ amount: '5' });
        withdrawal.catch(() => undefined);
        await jest.advanceTimersByTimeAsync(3 * 60 * 1000 + 1000);
        await expect(withdrawal).rejects.toMatchObject({
          name: 'ExternalTransactionReceiptTimeoutError',
        });

        expect(emitsOf(FAILED)).toHaveLength(1);
        expect(emitsOf(FAILED)[0].properties).toMatchObject({
          mode: 'cashback',
          stage: 'on_chain',
          reason: 'tx_timeout',
          chain_id: '0xe708',
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('reports no_polling_chain at the estimation stage', async () => {
      const provider = buildMockProvider({
        withdrawCashback: jest.fn(),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue({ ...lineaEstimation, network: 'nope' }),
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(
        controller.withdrawCashback({ amount: '5' }),
      ).rejects.toThrow('Unable to resolve withdrawal network for monitoring');

      expect(emitsOf(FAILED)).toHaveLength(1);
      expect(emitsOf(FAILED)[0].properties).toMatchObject({
        stage: 'estimation',
        reason: 'no_polling_chain',
        chain_id: null,
      });
    });

    it('does not emit for a duplicate submit rejected while one is in flight', async () => {
      let resolveEstimation!: (value: unknown) => void;
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockResolvedValue({ txHash: '0xabc' }),
        getCashbackWithdrawEstimation: jest.fn().mockReturnValue(
          new Promise((resolve) => {
            resolveEstimation = resolve;
          }),
        ),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      wireRedeemNetworkMessenger(messenger);
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue();

      const first = controller.withdrawCashback({ amount: '5' });
      await expect(
        controller.withdrawCashback({ amount: '1' }),
      ).rejects.toBeInstanceOf(CardRedeemWithdrawalInProgressError);

      expect(emitsOf(STARTED)).toHaveLength(1);
      expect(emitsOf(FAILED)).toHaveLength(0);

      resolveEstimation(lineaEstimation);
      await first;
      expect(emitsOf(COMPLETED)).toHaveLength(1);
    });

    it('does not report a failure when monitoring is abandoned mid-withdrawal', async () => {
      let resolveSubmit!: (value: unknown) => void;
      const provider = buildMockProvider({
        withdrawCashback: jest.fn().mockReturnValue(
          new Promise((resolve) => {
            resolveSubmit = resolve;
          }),
        ),
        getCashbackWithdrawEstimation: jest
          .fn()
          .mockResolvedValue(lineaEstimation),
      });
      const { controller, messenger } = buildAuthenticatedController(provider);
      const providerRequest = wireRedeemNetworkMessenger(messenger);

      const withdrawal = controller.withdrawCashback({ amount: '5' });
      withdrawal.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Abandon while the submit is still in flight, so the monitor's first
      // `shouldContinue` check cancels without waiting on a poll interval.
      controller.clearRedeemWithdrawal();
      resolveSubmit({ txHash: '0xgone' });

      await expect(withdrawal).rejects.toMatchObject({
        name: 'ExternalTransactionMonitorCancelledError',
      });
      expect(providerRequest).not.toHaveBeenCalled();
      expect(emitsOf(FAILED)).toHaveLength(0);
      expect(emitsOf(COMPLETED)).toHaveLength(0);
      expect(emitsOf(STARTED)).toHaveLength(1);
    });
  });

  describe('listTransactions', () => {
    it('delegates to the provider with params and tokens', async () => {
      const page = {
        items: [{ id: 'tx-1' }],
        nextCursor: 'cursor-1',
      };
      const mockList = jest.fn().mockResolvedValue(page);
      const provider = buildMockProvider({ listTransactions: mockList });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.listTransactions({
        cursor: 'cursor-0',
      });

      expect(result).toStrictEqual(page);
      expect(mockList).toHaveBeenCalledWith(
        { cursor: 'cursor-0' },
        mockTokenSet,
      );
    });

    it('defaults to empty params', async () => {
      const mockList = jest.fn().mockResolvedValue({ items: [] });
      const provider = buildMockProvider({ listTransactions: mockList });
      const { controller } = buildAuthenticatedController(provider);

      await controller.listTransactions();

      expect(mockList).toHaveBeenCalledWith({}, mockTokenSet);
    });

    it('throws when the provider does not support transaction history', async () => {
      const provider = buildMockProvider({ listTransactions: undefined });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.listTransactions()).rejects.toThrow(
        'Transaction history not supported',
      );
    });
  });

  describe('getCardTransaction', () => {
    it('delegates to provider.getTransaction when available', async () => {
      const details = {
        id: 'tx-1',
        providerId: 'baanx',
        cardFirstSix: '123456',
      };
      const mockGetTransaction = jest.fn().mockResolvedValue(details);
      const provider = buildMockProvider({
        getTransaction: mockGetTransaction,
        listTransactions: jest.fn(),
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCardTransaction('tx-1');

      expect(result).toStrictEqual(details);
      expect(mockGetTransaction).toHaveBeenCalledWith('tx-1', mockTokenSet);
      expect(provider.listTransactions).not.toHaveBeenCalled();
    });

    it('falls back to listTransactions when getTransaction is unavailable', async () => {
      const match = { id: 'tx-2', providerId: 'baanx' };
      const mockList = jest.fn().mockResolvedValue({
        items: [{ id: 'tx-1' }, match],
      });
      const provider = buildMockProvider({
        getTransaction: undefined,
        listTransactions: mockList,
      });
      const { controller } = buildAuthenticatedController(provider);

      const result = await controller.getCardTransaction('tx-2');

      expect(result).toStrictEqual(match);
      expect(mockList).toHaveBeenCalledWith({ limit: 50 }, mockTokenSet);
    });

    it('throws NotFound when the transaction is missing from the list fallback', async () => {
      const mockList = jest.fn().mockResolvedValue({
        items: [{ id: 'tx-other' }],
      });
      const provider = buildMockProvider({
        getTransaction: undefined,
        listTransactions: mockList,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCardTransaction('tx-missing')).rejects.toEqual(
        expect.objectContaining({
          code: CardProviderErrorCode.NotFound,
          message: 'Transaction not found: tx-missing',
          statusCode: 404,
        }),
      );
    });

    it('propagates listTransactions unsupported errors from the fallback path', async () => {
      const provider = buildMockProvider({
        getTransaction: undefined,
        listTransactions: undefined,
      });
      const { controller } = buildAuthenticatedController(provider);

      await expect(controller.getCardTransaction('tx-1')).rejects.toThrow(
        'Transaction history not supported',
      );
    });
  });

  describe('getCardHomeData — unauthenticated path', () => {
    it('returns empty data when no valid tokens exist', async () => {
      const provider = buildMockProvider();
      mockTokenStore.get.mockResolvedValue(null);

      const { controller } = buildControllerWithMockMessenger(provider, {
        isAuthenticated: false,
      });

      const result = await controller.getCardHomeData('0xabc');

      expect(provider.getCardHomeData).not.toHaveBeenCalled();
      expect(result).toStrictEqual(emptyCardHomeData());
    });

    it('returns empty data for a provider with no session', async () => {
      const immersve = buildMockProvider({ id: 'immersve' });
      const baanx = buildMockProvider({ id: 'baanx' });
      mockTokenStore.get.mockResolvedValue(null);

      const messenger = buildMessengerWithEvmAccount();
      const controller = new CardController({
        ...hostOptions,
        cardService: buildMockCardService(),
        messenger,
        providers: { immersve, baanx },
        state: {
          activeProviderId: 'immersve',
          isAuthenticated: false,
        },
      });

      const result = await controller.getCardHomeData('0xabc');

      expect(baanx.getCardHomeData).not.toHaveBeenCalled();
      expect(immersve.getCardHomeData).not.toHaveBeenCalled();
      expect(result).toStrictEqual(emptyCardHomeData());
    });
  });
});

describe('CardController — Immersve onboarding pass-throughs', () => {
  beforeEach(() => jest.clearAllMocks());

  const withValidSession = (overrides: Partial<ICardProvider> = {}) => {
    const provider = buildMockProvider({ id: 'baanx', ...overrides });
    provider.validateTokens.mockReturnValue('valid');
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    const controller = buildController(provider);
    return { controller, provider };
  };

  it('resolveMoneyAccountFundingSourceId delegates to the active provider with valid tokens', async () => {
    const resolveMoneyAccountFundingSource = jest
      .fn()
      .mockResolvedValue({ id: 'fs-money' });
    const { controller } = withValidSession({
      resolveMoneyAccountFundingSource,
    });

    const result = await controller.resolveMoneyAccountFundingSourceId(
      '0x000000000000000000000000000000000000dEaD',
    );

    expect(resolveMoneyAccountFundingSource).toHaveBeenCalledWith(
      '0x000000000000000000000000000000000000dEaD',
      mockTokenSet,
    );
    expect(result).toBe('fs-money');
  });

  it('resolveMoneyAccountFundingSourceId throws when the provider does not support it', async () => {
    const { controller } = withValidSession({
      resolveMoneyAccountFundingSource: undefined,
    });

    await expect(
      controller.resolveMoneyAccountFundingSourceId(
        '0x000000000000000000000000000000000000dEaD',
      ),
    ).rejects.toThrow('Money account funding source resolution not supported');
  });

  it('createFundingSource delegates to the active provider with valid tokens', async () => {
    const createFundingSource = jest.fn().mockResolvedValue({ id: 'fs-1' });
    const { controller } = withValidSession({ createFundingSource });

    const result = await controller.createFundingSource();

    expect(createFundingSource).toHaveBeenCalledWith(mockTokenSet);
    expect(result).toStrictEqual({ id: 'fs-1' });
  });

  it('getFundingSources delegates to the active provider with valid tokens', async () => {
    const getFundingSources = jest.fn().mockResolvedValue([{ id: 'fs-1' }]);
    const { controller } = withValidSession({ getFundingSources });

    const result = await controller.getFundingSources();

    expect(getFundingSources).toHaveBeenCalledWith(mockTokenSet);
    expect(result).toStrictEqual([{ id: 'fs-1' }]);
  });

  it('getResumeCardInfo delegates to the immersve provider with valid tokens', async () => {
    const immersve = new ImmersveProvider({
      service: {
        get: jest.fn(),
        post: jest.fn(),
        patch: jest.fn(),
      } as unknown as ImmersveService,
      config: {
        apiKey: 'test-key',
        baseUrl: 'https://api.test.immersve.com',
        secureBaseUrl: 'https://test-sec.immersve.com',
        clientApplicationId: 'client-app-1',
        appUrl: 'https://app.immersve.com',
      } satisfies ImmersveProviderConfig,
    });
    const getResumeCardInfo = jest
      .spyOn(immersve, 'getResumeCardInfo')
      .mockResolvedValue({
        cardProgramId: 'program-1',
        fundingSourceIds: ['fs-1'],
      });

    const baanx = buildMockProvider({ id: 'baanx' });
    baanx.validateTokens.mockReturnValue('valid');
    mockTokenStore.get.mockResolvedValue(mockTokenSet);
    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger: buildMessenger(),
      providers: { baanx, immersve },
      state: { activeProviderId: 'baanx' },
    });

    const result = await controller.getResumeCardInfo();

    expect(getResumeCardInfo).toHaveBeenCalledWith(mockTokenSet);
    expect(result).toStrictEqual({
      cardProgramId: 'program-1',
      fundingSourceIds: ['fs-1'],
    });
  });

  it('getResumeCardInfo returns null when immersve provider is not registered', async () => {
    const { controller } = withValidSession();

    await expect(controller.getResumeCardInfo()).resolves.toBeNull();
  });

  it('getSpendingPrerequisites forwards fundingSourceId + params with tokens', async () => {
    const getSpendingPrerequisites = jest
      .fn()
      .mockResolvedValue({ prerequisites: [] });
    const { controller } = withValidSession({ getSpendingPrerequisites });

    await controller.getSpendingPrerequisites('fs-1', { kycRegion: 'GB' });

    expect(getSpendingPrerequisites).toHaveBeenCalledWith(
      'fs-1',
      { kycRegion: 'GB' },
      mockTokenSet,
    );
  });

  it('createCard forwards fundingSourceId with tokens', async () => {
    const createCard = jest.fn().mockResolvedValue({ cardId: 'card-1' });
    const { controller } = withValidSession({ createCard });

    const result = await controller.createCard('fs-1');

    expect(createCard).toHaveBeenCalledWith('fs-1', mockTokenSet);
    expect(result).toStrictEqual({ cardId: 'card-1' });
  });

  it('getContactDetails forwards valid tokens and returns contact details', async () => {
    const getContactDetails = jest.fn().mockResolvedValue({
      email: 'cardholder@example.com',
      phone: '+441234567890',
    });
    const { controller } = withValidSession({ getContactDetails });

    const result = await controller.getContactDetails();

    expect(getContactDetails).toHaveBeenCalledWith(mockTokenSet);
    expect(result).toStrictEqual({
      email: 'cardholder@example.com',
      phone: '+441234567890',
    });
  });

  it('getContactDetails throws when the active provider does not support contact reads', async () => {
    const { controller } = withValidSession();

    await expect(controller.getContactDetails()).rejects.toMatchObject({
      message: 'Contact details retrieval not supported',
    });
  });

  it('patchContactDetails forwards details with tokens', async () => {
    const patchContactDetails = jest.fn().mockResolvedValue(undefined);
    const { controller } = withValidSession({ patchContactDetails });

    await controller.patchContactDetails({ email: 'a@b.co' });

    expect(patchContactDetails).toHaveBeenCalledWith(
      { email: 'a@b.co' },
      mockTokenSet,
    );
  });

  it('throws when the active provider does not support the capability', async () => {
    const { controller } = withValidSession();

    await expect(
      controller.getSpendingPrerequisites('fs-1', {}),
    ).rejects.toBeInstanceOf(CardProviderError);
  });

  describe('getSupportedRegions', () => {
    const supportedRegionsResponse = {
      provider: 'immersve' as const,
      regions: [],
    };

    it('delegates to CardService with the given provider id', async () => {
      const getSupportedRegions = jest
        .fn()
        .mockResolvedValue(supportedRegionsResponse);
      const controller = buildController(
        buildMockProvider(),
        {},
        buildMockCardService({ getSupportedRegions }),
      );

      const result = await controller.getSupportedRegions(
        CardProviderIds.Immersve,
      );

      expect(getSupportedRegions).toHaveBeenCalledWith(
        CardProviderIds.Immersve,
      );
      expect(result).toStrictEqual(supportedRegionsResponse);
    });

    it('maps 502 CardApiError to ServerError', async () => {
      const getSupportedRegions = jest
        .fn()
        .mockRejectedValue(
          new CardApiError(
            502,
            '/v1/providers/immersve/supported-regions',
            'Upstream unavailable',
          ),
        );
      const controller = buildController(
        buildMockProvider(),
        {},
        buildMockCardService({ getSupportedRegions }),
      );

      await expect(
        controller.getSupportedRegions(CardProviderIds.Immersve),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.ServerError,
        statusCode: 502,
        message: 'Supported regions are temporarily unavailable',
      });
    });

    it('maps missing base URL CardApiError to Network', async () => {
      const getSupportedRegions = jest
        .fn()
        .mockRejectedValue(
          new CardApiError(
            0,
            '/v1/providers/immersve/supported-regions',
            'Card API base URL is not configured',
          ),
        );
      const controller = buildController(
        buildMockProvider(),
        {},
        buildMockCardService({ getSupportedRegions }),
      );

      await expect(
        controller.getSupportedRegions(CardProviderIds.Immersve),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.Network,
        statusCode: 0,
      });
    });
  });
});

describe('CardController — sign-in resolution and migration', () => {
  const IMMERSVE_FLAGS = {
    cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
    cardImmersveCountries: ['GB'],
    cardUkMigrationSignInRouting: { enabled: true, minimumVersion: '0.0.0' },
  };

  const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const ADDR_C = '0xcccccccccccccccccccccccccccccccccccccccc';

  function buildSignInController({
    flags = IMMERSVE_FLAGS,
    lookupAccount,
    state = {},
  }: {
    flags?: Record<string, unknown>;
    lookupAccount?: jest.Mock;
    state?: Partial<typeof defaultCardControllerState>;
  } = {}) {
    const messenger = buildMockMessenger();
    (messenger.call as jest.Mock).mockImplementation((action: string) => {
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: flags };
      }
      if (action === 'AccountsController:getState') {
        return {
          internalAccounts: {
            accounts: {
              'id-1': {
                address: ADDR_A,
                type: 'eip155:eoa',
                scopes: ['eip155:0'],
              },
            },
            selectedAccount: 'id-1',
          },
        };
      }
      if (action === 'KeyringController:signPersonalMessage') {
        return '0xsignature';
      }
      return undefined;
    });

    const immersve = buildMockProvider({
      id: CardProviderIds.Immersve,
      capabilities: { authMethod: 'siwe' } as ICardProvider['capabilities'],
      lookupAccount: lookupAccount ?? jest.fn().mockResolvedValue('not_found'),
      initiateAuth: jest.fn().mockResolvedValue({
        id: 'sess-1',
        currentStep: { type: 'siwe', message: 'Sign in' },
        _metadata: { address: ADDR_A, country: 'GB' },
      }),
      submitCredentials: jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          ...mockTokenSet,
          providerUserId: 'imv-user',
          accountAddress: ADDR_A,
        },
      }),
    });
    const baanx = buildMockProvider({
      id: CardProviderIds.Baanx,
      capabilities: {
        authMethod: 'email_password',
      } as ICardProvider['capabilities'],
    });

    const controller = new CardController({
      ...hostOptions,
      cardService: buildMockCardService(),
      messenger,
      providers: {
        [CardProviderIds.Immersve]: immersve,
        [CardProviderIds.Baanx]: baanx,
      },
      state,
    });

    return { controller, immersve, baanx, messenger };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockTokenStore.get.mockResolvedValue(null);
    mockTokenStore.set.mockResolvedValue(true);
    mockTokenStore.remove.mockResolvedValue(true);
  });

  it('includes signInLink and accountLookupCache in default state', () => {
    const { controller } = buildSignInController();
    expect(controller.state.signInLink).toBeNull();
    expect(controller.state.accountLookupCache).toStrictEqual({});
  });

  describe('getSignInOptions', () => {
    it('returns Immersve SIWE + Baanx email for GB when Immersve claims the country', () => {
      const { controller } = buildSignInController();
      expect(controller.getSignInOptions('GB')).toStrictEqual([
        { providerId: CardProviderIds.Immersve, method: 'siwe' },
        { providerId: CardProviderIds.Baanx, method: 'email_password' },
      ]);
    });

    it('returns a single email option for US', () => {
      const { controller } = buildSignInController();
      expect(controller.getSignInOptions('US')).toStrictEqual([
        { providerId: CardProviderIds.Baanx, method: 'email_password' },
      ]);
    });
  });

  describe('resolveSignIn', () => {
    it('returns wallet from a completed record when the address is on device', async () => {
      const { controller } = buildSignInController({
        state: {
          signInLink: {
            providerId: CardProviderIds.Immersve,
            status: 'completed',
            address: ADDR_A,
            updatedAt: Date.now(),
          } as unknown as Record<string, Json>,
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'wallet',
        source: 'record',
        address: ADDR_A,
      });
    });

    it('returns wallet_account_missing when the record address is off-device', async () => {
      const { controller } = buildSignInController({
        state: {
          signInLink: {
            providerId: CardProviderIds.Immersve,
            status: 'linked',
            address: ADDR_B,
            updatedAt: Date.now(),
          } as unknown as Record<string, Json>,
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'wallet_account_missing',
        address: ADDR_B,
      });
    });

    it('returns resume for a started record', async () => {
      const { controller } = buildSignInController({
        state: {
          signInLink: {
            providerId: CardProviderIds.Immersve,
            status: 'started',
            address: ADDR_A,
            stage: 'identity',
            updatedAt: Date.now(),
          } as unknown as Record<string, Json>,
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'resume',
        address: ADDR_A,
        stage: 'identity',
      });
    });

    it('returns wallet_account_missing when a started record address is off-device', async () => {
      const { controller } = buildSignInController({
        state: {
          signInLink: {
            providerId: CardProviderIds.Immersve,
            status: 'started',
            address: ADDR_B,
            stage: 'identity',
            updatedAt: Date.now(),
          } as unknown as Record<string, Json>,
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'wallet_account_missing',
        address: ADDR_B,
      });
    });

    it('returns email for a single-option country without lookups', async () => {
      const lookupAccount = jest.fn();
      const { controller } = buildSignInController({ lookupAccount });

      await expect(
        controller.resolveSignIn({
          country: 'US',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({ kind: 'email' });
      expect(lookupAccount).not.toHaveBeenCalled();
    });

    it('skips lookups and returns unresolved when routing flag is off', async () => {
      const lookupAccount = jest.fn();
      const { controller } = buildSignInController({
        lookupAccount,
        flags: {
          cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
          cardImmersveCountries: ['GB'],
          cardUkMigrationSignInRouting: {
            enabled: false,
            minimumVersion: '0.0.0',
          },
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A, ADDR_B, ADDR_C],
          deviceAddresses: [ADDR_A, ADDR_B, ADDR_C],
        }),
      ).resolves.toMatchObject({
        kind: 'unresolved',
        reason: 'no_match',
      });
      expect(lookupAccount).not.toHaveBeenCalled();
    });

    it('writes a linked record when a candidate is found', async () => {
      const lookupAccount = jest
        .fn()
        .mockResolvedValueOnce('not_found')
        .mockResolvedValueOnce('found')
        .mockResolvedValueOnce('not_found');
      const { controller } = buildSignInController({ lookupAccount });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A, ADDR_B, ADDR_C],
          deviceAddresses: [ADDR_A, ADDR_B, ADDR_C],
        }),
      ).resolves.toMatchObject({
        kind: 'wallet',
        source: 'lookup',
        address: ADDR_B,
      });
      expect(controller.getSignInLink()).toMatchObject({
        status: 'linked',
        address: ADDR_B,
        providerId: CardProviderIds.Immersve,
      });
    });

    it('returns unresolved no_match when all candidates are not_found', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('not_found');
      const { controller } = buildSignInController({ lookupAccount });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A, ADDR_B],
          deviceAddresses: [ADDR_A, ADDR_B],
        }),
      ).resolves.toMatchObject({
        kind: 'unresolved',
        reason: 'no_match',
      });
    });

    it('returns unresolved check_failed when any lookup is unknown', async () => {
      const lookupAccount = jest
        .fn()
        .mockResolvedValueOnce('not_found')
        .mockResolvedValueOnce('unknown');
      const { controller } = buildSignInController({ lookupAccount });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A, ADDR_B],
          deviceAddresses: [ADDR_A, ADDR_B],
        }),
      ).resolves.toMatchObject({
        kind: 'unresolved',
        reason: 'check_failed',
      });
    });

    it('reuses a cached found result without calling lookup again', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const { controller } = buildSignInController({ lookupAccount });

      await controller.resolveSignIn({
        country: 'GB',
        candidateAddresses: [ADDR_A],
        deviceAddresses: [ADDR_A],
      });
      expect(lookupAccount).toHaveBeenCalledTimes(1);

      const { controller: controller2 } = buildSignInController({
        lookupAccount,
        state: {
          accountLookupCache: controller.state.accountLookupCache,
          signInLink: null,
        },
      });

      await controller2.resolveSignIn({
        country: 'GB',
        candidateAddresses: [ADDR_A],
        deviceAddresses: [ADDR_A],
      });
      expect(lookupAccount).toHaveBeenCalledTimes(1);
    });

    it('reuses a cached not_found result within the 24h TTL', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const cacheKey = `${CardProviderIds.Immersve}:${ADDR_A.toLowerCase()}`;
      const { controller } = buildSignInController({
        lookupAccount,
        state: {
          accountLookupCache: {
            [cacheKey]: { result: 'not_found', checkedAt: Date.now() },
          },
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'unresolved',
        reason: 'no_match',
      });
      expect(lookupAccount).not.toHaveBeenCalled();
    });

    it('looks up again when a cached not_found result is older than 24h', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const cacheKey = `${CardProviderIds.Immersve}:${ADDR_A.toLowerCase()}`;
      const { controller } = buildSignInController({
        lookupAccount,
        state: {
          accountLookupCache: {
            [cacheKey]: {
              result: 'not_found',
              checkedAt: Date.now() - 25 * 60 * 60 * 1000,
            },
          },
        },
      });

      await expect(
        controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        }),
      ).resolves.toMatchObject({
        kind: 'wallet',
        source: 'lookup',
        address: ADDR_A,
      });
      expect(lookupAccount).toHaveBeenCalledTimes(1);
    });

    it('times out slow lookups after 2s as check_failed', async () => {
      jest.useFakeTimers();
      try {
        const lookupAccount = jest.fn(
          () =>
            new Promise<'found' | 'not_found' | 'unknown'>(() => {
              // hang
            }),
        );
        const { controller } = buildSignInController({ lookupAccount });

        const promise = controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A],
          deviceAddresses: [ADDR_A],
        });
        await jest.advanceTimersByTimeAsync(2000);
        await expect(promise).resolves.toMatchObject({
          kind: 'unresolved',
          reason: 'check_failed',
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps a found result when another candidate hangs past the timeout', async () => {
      jest.useFakeTimers();
      try {
        const lookupAccount = jest.fn((address: string) => {
          if (address === ADDR_A) {
            return Promise.resolve('found' as const);
          }
          return new Promise<'found' | 'not_found' | 'unknown'>(() => {
            // hang
          });
        });
        const { controller } = buildSignInController({ lookupAccount });

        const promise = controller.resolveSignIn({
          country: 'GB',
          candidateAddresses: [ADDR_A, ADDR_B],
          deviceAddresses: [ADDR_A, ADDR_B],
        });
        await jest.advanceTimersByTimeAsync(2000);
        await expect(promise).resolves.toMatchObject({
          kind: 'wallet',
          source: 'lookup',
          address: ADDR_A,
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('verifyAccountForSignIn', () => {
    it('returns the live lookup result and caches found/not_found', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const { controller } = buildSignInController({ lookupAccount });
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };

      await expect(
        controller.verifyAccountForSignIn(ADDR_A, option),
      ).resolves.toBe('found');
      await expect(
        controller.verifyAccountForSignIn(ADDR_A, option),
      ).resolves.toBe('found');
      expect(lookupAccount).toHaveBeenCalledTimes(1);
    });
  });

  describe('authenticateWithWallet / migration', () => {
    it('records started only when beginMigration was called', async () => {
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };

      const { controller } = buildSignInController();
      await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });
      expect(controller.getSignInLink()?.status).toBe('linked');

      const { controller: migrating } = buildSignInController();
      migrating.beginMigration();
      await migrating.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });
      expect(migrating.getSignInLink()?.status).toBe('started');
    });

    it('cancelMigration prevents writing started on the next SIWE auth', async () => {
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };
      const { controller } = buildSignInController();

      controller.beginMigration();
      controller.cancelMigration();
      await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });

      expect(controller.getSignInLink()?.status).toBe('linked');
    });

    it('does not write started for email_password even if migration flag is set', async () => {
      const { controller, baanx } = buildSignInController();
      (baanx.initiateAuth as jest.Mock).mockResolvedValue({
        id: 'sess-1',
        currentStep: { type: 'email_password' },
      });
      (baanx.submitCredentials as jest.Mock).mockResolvedValue({
        done: true,
        tokenSet: mockTokenSet,
      });

      controller.beginMigration();
      controller.selectSignInOption(
        { providerId: CardProviderIds.Baanx, method: 'email_password' },
        'GB',
      );
      await controller.initiateAuth('GB');
      await controller.submitCredentials({
        type: 'email_password',
        email: 'a@b.com',
        password: 'pass',
      });

      expect(controller.getSignInLink()).toBeNull();
    });

    it('markMigrationCompleted writes completed and logs out the previous provider', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      const { controller, baanx } = buildSignInController({
        state: {
          activeProviderId: CardProviderIds.Immersve,
          isAuthenticated: true,
          signInLink: {
            providerId: CardProviderIds.Immersve,
            status: 'started',
            address: ADDR_A,
            updatedAt: Date.now(),
          } as unknown as Record<string, Json>,
        },
      });

      await controller.markMigrationCompleted();

      expect(controller.getSignInLink()?.status).toBe('completed');
      expect(baanx.logout).toHaveBeenCalled();
      expect(mockTokenStore.remove).toHaveBeenCalledWith(CardProviderIds.Baanx);
    });

    it('keeps the session on an MFA step and links the wallet after the code', async () => {
      const { controller, immersve } = buildSignInController();
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };
      (immersve.submitCredentials as jest.Mock)
        .mockResolvedValueOnce({
          done: false,
          nextStep: {
            type: 'mfa_select',
            options: [
              { method: 'email', maskedDestination: 'j***@example.com' },
            ],
          },
        })
        .mockResolvedValueOnce({
          done: true,
          tokenSet: {
            ...mockTokenSet,
            providerUserId: 'imv-user',
            accountAddress: ADDR_A,
          },
        });

      const pending = await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });

      expect(pending.nextStep).toMatchObject({ type: 'mfa_select' });
      expect(controller.getCurrentAuthStep()).toMatchObject({
        type: 'mfa_select',
      });
      expect(controller.getSignInLink()).toBeNull();

      await controller.submitCredentials({ type: 'mfa_code', code: '123456' });

      expect(controller.getSignInLink()).toMatchObject({
        status: 'linked',
        address: ADDR_A,
        providerId: CardProviderIds.Immersve,
        providerUserId: 'imv-user',
      });
      expect(controller.getCurrentAuthStep()).toBeNull();
    });

    it('clears the session when MFA requires a restart and keeps it for a bad code', async () => {
      const { controller, immersve } = buildSignInController();
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };
      (immersve.submitCredentials as jest.Mock).mockResolvedValueOnce({
        done: false,
        nextStep: {
          type: 'mfa_select',
          options: [{ method: 'phone', maskedDestination: '+64 *****1234' }],
        },
      });

      await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });

      (immersve.submitCredentials as jest.Mock).mockRejectedValueOnce(
        new CardProviderError(
          CardProviderErrorCode.InvalidOtp,
          'Invalid MFA code',
          403,
          'MFA_CODE_INVALID',
        ),
      );
      await expect(
        controller.submitCredentials({ type: 'mfa_code', code: '000000' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.InvalidOtp });
      expect(controller.getCurrentAuthStep()).toMatchObject({
        type: 'mfa_select',
      });

      (immersve.submitCredentials as jest.Mock).mockRejectedValueOnce(
        new CardProviderError(
          CardProviderErrorCode.AuthRestartRequired,
          'Login must be restarted (MFA_CODE_EXPIRED)',
          403,
          'MFA_CODE_EXPIRED',
        ),
      );
      await expect(
        controller.submitCredentials({ type: 'mfa_code', code: '000000' }),
      ).rejects.toMatchObject({
        code: CardProviderErrorCode.AuthRestartRequired,
      });
      expect(controller.getCurrentAuthStep()).toBeNull();
    });

    it('abandonAuth drops the in-progress MFA session', async () => {
      const { controller, immersve } = buildSignInController();
      (immersve.submitCredentials as jest.Mock).mockResolvedValueOnce({
        done: false,
        nextStep: {
          type: 'mfa_select',
          options: [{ method: 'email', maskedDestination: 'j***@example.com' }],
        },
      });

      await controller.authenticateWithWallet({
        option: {
          providerId: CardProviderIds.Immersve,
          method: 'siwe',
        },
        address: ADDR_A,
        country: 'GB',
      });

      controller.abandonAuth();

      expect(controller.getCurrentAuthStep()).toBeNull();
      await expect(
        controller.submitCredentials({ type: 'mfa_code', code: '123456' }),
      ).rejects.toMatchObject({ code: CardProviderErrorCode.Unknown });
    });

    it('abandonAuth clears a migration so the next sign-in links the wallet', async () => {
      const { controller, immersve } = buildSignInController();
      const option = {
        providerId: CardProviderIds.Immersve,
        method: 'siwe' as const,
      };
      (immersve.submitCredentials as jest.Mock).mockResolvedValueOnce({
        done: false,
        nextStep: {
          type: 'mfa_select',
          options: [{ method: 'email', maskedDestination: 'j***@example.com' }],
        },
      });

      controller.beginMigration();
      await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });
      controller.abandonAuth();

      (immersve.submitCredentials as jest.Mock).mockResolvedValueOnce({
        done: true,
        tokenSet: {
          ...mockTokenSet,
          providerUserId: 'imv-user',
          accountAddress: ADDR_A,
        },
      });
      await controller.authenticateWithWallet({
        option,
        address: ADDR_A,
        country: 'GB',
      });

      expect(controller.getSignInLink()?.status).toBe('linked');
    });

    it('uses nextSessionId for the following MFA post', async () => {
      const { controller, immersve } = buildSignInController();
      (immersve.submitCredentials as jest.Mock)
        .mockResolvedValueOnce({
          done: false,
          nextSessionId: 'login-req-2',
          nextStep: {
            type: 'mfa_select',
            options: [
              { method: 'email', maskedDestination: 'j***@example.com' },
            ],
          },
        })
        .mockResolvedValueOnce({
          done: false,
          nextStep: {
            type: 'mfa_code',
            method: 'email',
            maskedDestination: 'j***@example.com',
            expiresAt: null,
          },
        });

      await controller.authenticateWithWallet({
        option: {
          providerId: CardProviderIds.Immersve,
          method: 'siwe',
        },
        address: ADDR_A,
        country: 'GB',
      });
      await controller.submitCredentials({
        type: 'mfa_method',
        method: 'email',
        destination: 'jane@example.com',
      });

      expect(immersve.submitCredentials).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'login-req-2' }),
        expect.objectContaining({ type: 'mfa_method' }),
      );
    });

    it('records a started link when migration finishes on the MFA code', async () => {
      const { controller, immersve } = buildSignInController();
      (immersve.submitCredentials as jest.Mock)
        .mockResolvedValueOnce({
          done: false,
          nextStep: {
            type: 'mfa_select',
            options: [
              { method: 'email', maskedDestination: 'j***@example.com' },
            ],
          },
        })
        .mockResolvedValueOnce({
          done: true,
          tokenSet: {
            ...mockTokenSet,
            providerUserId: 'imv-user',
            accountAddress: ADDR_A,
          },
        });

      controller.beginMigration();
      await controller.authenticateWithWallet({
        option: {
          providerId: CardProviderIds.Immersve,
          method: 'siwe',
        },
        address: ADDR_A,
        country: 'GB',
      });
      await controller.submitCredentials({ type: 'mfa_code', code: '123456' });

      expect(controller.getSignInLink()).toMatchObject({
        status: 'started',
        stage: 'identity',
        address: ADDR_A,
      });
    });

    it('logoutProvider clears tokens without touching the active session', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      const { controller, baanx } = buildSignInController({
        state: {
          activeProviderId: CardProviderIds.Immersve,
          isAuthenticated: true,
        },
      });

      await controller.logoutProvider(CardProviderIds.Baanx);

      expect(baanx.logout).toHaveBeenCalled();
      expect(controller.state.activeProviderId).toBe(CardProviderIds.Immersve);
      expect(controller.state.isAuthenticated).toBe(true);
    });
  });

  describe('requestLegacyAccountClosure', () => {
    it('calls the Baanx provider even when Immersve is the active provider', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      const { controller, baanx } = buildSignInController({
        state: {
          activeProviderId: CardProviderIds.Immersve,
          isAuthenticated: true,
        },
      });
      baanx.validateTokens.mockReturnValue('valid');
      baanx.requestAccountClosure = jest.fn().mockResolvedValue(undefined);

      await controller.requestLegacyAccountClosure();

      expect(mockTokenStore.get).toHaveBeenCalledWith(CardProviderIds.Baanx);
      expect(baanx.requestAccountClosure).toHaveBeenCalledWith(mockTokenSet);
    });

    it('does nothing when there are no Baanx tokens', async () => {
      mockTokenStore.get.mockResolvedValue(null);
      const { controller, baanx } = buildSignInController();
      baanx.requestAccountClosure = jest.fn();

      await controller.requestLegacyAccountClosure();

      expect(baanx.requestAccountClosure).not.toHaveBeenCalled();
    });

    it('does nothing when Baanx tokens are expired', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      const { controller, baanx } = buildSignInController();
      baanx.validateTokens.mockReturnValue('expired');
      baanx.requestAccountClosure = jest.fn();

      await controller.requestLegacyAccountClosure();

      expect(baanx.requestAccountClosure).not.toHaveBeenCalled();
    });

    it('swallows and logs provider errors', async () => {
      mockTokenStore.get.mockResolvedValue(mockTokenSet);
      const { controller, baanx } = buildSignInController();
      baanx.validateTokens.mockReturnValue('valid');
      const error = new Error('closure failed');
      baanx.requestAccountClosure = jest.fn().mockRejectedValue(error);
      jest.mocked(Logger.error).mockClear();

      await expect(
        controller.requestLegacyAccountClosure(),
      ).resolves.toBeUndefined();

      expect(Logger.error).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          tags: { feature: 'card', provider: CardProviderIds.Baanx },
          context: expect.objectContaining({
            name: 'CardController',
            data: { method: 'requestLegacyAccountClosure' },
          }),
        }),
      );
    });
  });

  describe('selectSignInOption', () => {
    it('pins activeProviderId without re-resolving from country', () => {
      const { controller } = buildSignInController({
        state: { activeProviderId: CardProviderIds.Immersve },
      });

      controller.selectSignInOption(
        {
          providerId: CardProviderIds.Baanx,
          method: 'email_password',
        },
        'GB',
      );

      expect(controller.state.activeProviderId).toBe(CardProviderIds.Baanx);
      expect(controller.state.selectedCountry).toBe('GB');
    });
  });

  describe('resolveCardOrangeWork', () => {
    const openFlags = {
      subscriptionMoneyAccountOrangeEnabled: true,
      cardOrangeEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
        providers: { immersve: true, baanx: true },
      },
    };

    function buildOrangeController(
      remoteFeatureFlags: Record<string, Json> = openFlags,
      options: {
        isBasicFunctionalityEnabled?: () => boolean;
        cardLinkApiBlocked?: boolean;
      } = {},
    ) {
      const getOrangeAdmission: jest.MockedFunction<
        CardService['getOrangeAdmission']
      > = jest.fn();
      const messenger = buildMessengerWithEvmAccount();
      const base = (messenger.call as jest.Mock).getMockImplementation();
      (messenger.call as jest.Mock).mockImplementation(
        (action: string, ...args: unknown[]) => {
          if (action === 'RemoteFeatureFlagController:getState') {
            return { remoteFeatureFlags };
          }
          if (action === 'AuthenticationController:getBearerToken') {
            return 'jwt';
          }
          return base?.(action, ...args);
        },
      );
      const controller = new CardController({
        ...hostOptions,
        isBasicFunctionalityEnabled:
          options.isBasicFunctionalityEnabled ??
          hostOptions.isBasicFunctionalityEnabled,
        messenger,
        providers: { baanx: buildMockProvider() },
        cardService: buildMockCardService({ getOrangeAdmission }),
        state: {
          activeProviderId: 'baanx',
          cardLinkApiBlocked: options.cardLinkApiBlocked ?? false,
        },
      });
      return { controller, getOrangeAdmission, messenger };
    }

    it('does not call card-api while the remote policy is closed', async () => {
      const { controller, getOrangeAdmission } = buildOrangeController({});

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(false);
      expect(getOrangeAdmission).not.toHaveBeenCalled();
    });

    it('defers the work when card-api does not answer', async () => {
      const { controller, getOrangeAdmission } = buildOrangeController();
      getOrangeAdmission.mockRejectedValue(new Error('offline'));

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(false);
      expect(getOrangeAdmission).toHaveBeenCalledWith('baanx', 'jwt');
    });

    it('starts a new link when card-api admits it', async () => {
      const { controller, getOrangeAdmission } = buildOrangeController();
      getOrangeAdmission.mockResolvedValue({
        admitNewIntegrations: true,
        executeSwitches: false,
        acceptBoostOptIns: false,
      });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(true);
    });

    it('skips promotions when card-api closes admission for an outdated client', async () => {
      const { controller, getOrangeAdmission } = buildOrangeController();
      getOrangeAdmission.mockResolvedValue({
        admitNewIntegrations: false,
        executeSwitches: false,
        acceptBoostOptIns: false,
      });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'promotion',
      });

      expect(getOrangeAdmission).toHaveBeenCalledWith('baanx', 'jwt');
      expect(allowed).toBe(false);
    });

    it('does not request admission when basic functionality is off', async () => {
      const { controller, getOrangeAdmission, messenger } =
        buildOrangeController(openFlags, {
          isBasicFunctionalityEnabled: () => false,
        });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(false);
      expect(getOrangeAdmission).not.toHaveBeenCalled();
      expect(messenger.call).not.toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
    });

    it('does not request admission when basic functionality cannot be read', async () => {
      const { controller, getOrangeAdmission, messenger } =
        buildOrangeController(openFlags, {
          isBasicFunctionalityEnabled: () => {
            throw new Error('basic functionality unreadable');
          },
        });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(false);
      expect(getOrangeAdmission).not.toHaveBeenCalled();
      expect(messenger.call).not.toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
    });

    it('still requests admission when the card-link switch is closed', async () => {
      const { controller, getOrangeAdmission, messenger } =
        buildOrangeController({
          ...openFlags,
          cardLinkApi: { enabled: false, minimumVersion: '0.0.0' },
        });
      getOrangeAdmission.mockResolvedValue({
        admitNewIntegrations: true,
        executeSwitches: false,
        acceptBoostOptIns: false,
      });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(true);
      expect(getOrangeAdmission).toHaveBeenCalledWith('baanx', 'jwt');
      expect(messenger.call).toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
    });

    it('still requests admission when card links are blocked for this session', async () => {
      const { controller, getOrangeAdmission, messenger } =
        buildOrangeController(openFlags, { cardLinkApiBlocked: true });
      getOrangeAdmission.mockResolvedValue({
        admitNewIntegrations: true,
        executeSwitches: false,
        acceptBoostOptIns: false,
      });

      const allowed = await controller.resolveCardOrangeWork({
        work: 'new-link',
      });

      expect(allowed).toBe(true);
      expect(getOrangeAdmission).toHaveBeenCalledWith('baanx', 'jwt');
      expect(messenger.call).toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
    });
  });
});
