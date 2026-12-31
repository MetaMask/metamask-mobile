import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@metamask/byte-utils';
import { deriveStateFromMetadata } from '@metamask/base-controller';
import { CardController, defaultCardControllerState } from './CardController';
import type { CardService } from './services/CardService';
import { CardApiError } from './services/BaanxService';
import type {
  CardControllerMessenger,
  CardControllerState,
  CardLink,
} from './types';
import {
  CardProviderError,
  CardProviderErrorCode,
  type ICardProvider,
} from './provider-types';
import { CardTokenStore } from './CardTokenStore';
import Logger from '../../../../util/Logger';
import {
  DEFAULT_IMMERSVE_CHAINS,
  IMMERSVE_MONEY_ACCOUNT_TOKEN_ADDRESS,
} from '../../../../selectors/featureFlagController/card/defaults';

jest.mock('./CardTokenStore');
jest.mock('./CardOnboardingStore');
jest.mock('../../../../util/Logger');
const mockTrackEvent = jest.fn();
jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
  },
}));
jest.mock('../../../../util/remoteFeatureFlag', () => ({
  validatedVersionGatedFeatureFlag: (flag?: { enabled?: boolean }) =>
    flag && typeof flag === 'object' && 'enabled' in flag
      ? (flag.enabled ?? false)
      : undefined,
}));
jest.mock('../../../redux', () => ({
  __esModule: true,
  default: { store: { dispatch: jest.fn(), getState: () => ({}) } },
}));

const REGISTRATION_REFERENCE = '7f1c2a9e-4b3d-4c8e-9a1f-2d6b5e8c0a3b';
const SELECTED_ADDRESS = '0xAbC0000000000000000000000000000000000001';
const CARDHOLDER_ADDRESS = '0xDeF0000000000000000000000000000000000002';

const testSha256 = async (text: string): Promise<Uint8Array> =>
  sha256(new TextEncoder().encode(text));

const refFor = (address: string) =>
  bytesToHex(sha256(new TextEncoder().encode(address.toLowerCase())));

const link = (overrides: Partial<CardLink> = {}): CardLink => ({
  provider: 'baanx',
  status: 'active',
  linkedAccountRef: null,
  closedReason: null,
  migratedToProvider: null,
  linkedAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

const apiError = (status: number, body: unknown = '') =>
  new CardApiError(
    status,
    '/v1/card/links',
    typeof body === 'string' ? body : JSON.stringify(body),
  );

/** A card-link bearer whose `sub` is the given profile. */
const bearerFor = (profileId: string) =>
  `e30.${Buffer.from(JSON.stringify({ sub: profileId })).toString('base64url')}.sig`;
const SESSION_PROFILE = 'profile-1';
const SESSION_BEARER = bearerFor(SESSION_PROFILE);
/** Bearer `setup` hands out unless a test passes its own. */
let defaultBearer = 'token-1';

interface Setup {
  flagEnabled?: boolean;
  basicFunctionality?: boolean;
  state?: Partial<CardControllerState>;
  getBearerToken?: jest.Mock;
  signPersonalMessage?: jest.Mock;
  keyrings?: { type: string; accounts: string[] }[];
  provider?: Partial<ICardProvider> & {
    getResumeCardInfo?: () => Promise<unknown>;
  };
  remoteFeatureFlags?: Record<string, unknown>;
}

function setup({
  flagEnabled = true,
  basicFunctionality = true,
  state = {},
  getBearerToken = jest.fn().mockResolvedValue(defaultBearer),
  signPersonalMessage = jest.fn().mockResolvedValue(undefined),
  keyrings = [{ type: 'HD Key Tree', accounts: [SELECTED_ADDRESS] }],
  provider = {},
  remoteFeatureFlags = {},
}: Setup = {}) {
  const subscriptions: Record<string, (...args: unknown[]) => void> = {};
  const selectors: Record<string, (state: unknown) => unknown> = {};
  const messenger = {
    subscribe: jest.fn(
      (
        event: string,
        handler: () => void,
        selector: (state: unknown) => unknown,
      ) => {
        subscriptions[event] = handler;
        selectors[event] = selector;
      },
    ),
    call: jest.fn((action: string, ...args: unknown[]) => {
      switch (action) {
        case 'RemoteFeatureFlagController:getState':
          return {
            remoteFeatureFlags: {
              cardLinkApi: { enabled: flagEnabled, minimumVersion: '0.0.0' },
              ...remoteFeatureFlags,
            },
          };
        case 'AuthenticationController:getBearerToken':
          return getBearerToken(...args);
        case 'KeyringController:getState':
          return { keyrings };
        case 'KeyringController:signPersonalMessage':
          return signPersonalMessage(...args);
        case 'AccountsController:getState':
          return {
            internalAccounts: {
              accounts: {
                'id-1': {
                  id: 'id-1',
                  address: SELECTED_ADDRESS,
                  type: 'eip155:eoa',
                  scopes: ['eip155:0'],
                },
              },
              selectedAccount: 'id-1',
            },
          };
        case 'AccountTreeController:getAccountFromSelectedAccountGroup':
          return {
            id: 'id-1',
            address: SELECTED_ADDRESS,
            type: 'eip155:eoa',
            scopes: ['eip155:0'],
          };
        default:
          return undefined;
      }
    }),
    publish: jest.fn(),
    registerActionHandler: jest.fn(),
    registerInitialEventPayload: jest.fn(),
    unregisterActionHandler: jest.fn(),
  } as unknown as CardControllerMessenger;

  const cardService = {
    getSupportedRegions: jest.fn(),
    getCardLinks: jest.fn().mockResolvedValue([]),
    postBaanxRegistration: jest.fn().mockResolvedValue(REGISTRATION_REFERENCE),
    putCardLink: jest.fn(
      async (providerId: CardLink['provider'], body: { status: string }) =>
        link({
          provider: providerId,
          status: body.status as CardLink['status'],
        }),
    ),
  };

  const baanx = {
    id: 'baanx',
    capabilities: { authMethod: 'email_password' },
    submitCredentials: jest.fn(),
    ...provider,
  } as unknown as ICardProvider;

  const controller = new CardController({
    messenger,
    providers: {
      baanx,
      immersve: {
        ...baanx,
        id: 'immersve',
        capabilities: { authMethod: 'siwe' },
      } as unknown as ICardProvider,
    },
    cardService: cardService as unknown as CardService,
    state: { ...defaultCardControllerState, selectedCountry: 'US', ...state },
    sha256: testSha256,
    isBasicFunctionalityEnabled: () => basicFunctionality,
  });

  return {
    controller,
    cardService,
    messenger,
    getBearerToken,
    signPersonalMessage,
    subscriptions,
    selectors,
  };
}

/** Lets fire-and-forget card-link promises settle. */
const flush = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('CardController card links', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('fetchCardLinks', () => {
    it('stores the bare array from GET /v1/card/links', async () => {
      const { controller, cardService } = setup();
      const links = [
        link(),
        link({ provider: 'immersve', status: 'onboarding' }),
      ];
      cardService.getCardLinks.mockResolvedValue(links);

      await controller.fetchCardLinks();

      expect(controller.state.cardLinks).toStrictEqual(links);
      expect(controller.state.cardLinksFetchedAt).toStrictEqual(
        expect.any(Number),
      );
    });

    it('calls getBearerToken with no argument', async () => {
      const { controller, messenger, cardService } = setup();

      await controller.fetchCardLinks();

      expect(messenger.call).toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
      expect(cardService.getCardLinks).toHaveBeenCalledWith('token-1');
    });

    it('makes no call when cardLinkApiEnabled is off', async () => {
      const { controller, cardService, getBearerToken } = setup({
        flagEnabled: false,
      });

      await controller.fetchCardLinks();

      expect(getBearerToken).not.toHaveBeenCalled();
      expect(cardService.getCardLinks).not.toHaveBeenCalled();
      expect(controller.state.cardLinks).toBeNull();
    });

    it('makes no call when the feature flag state cannot be read', async () => {
      const { controller, cardService, messenger } = setup();
      const call = messenger.call as unknown as jest.Mock;
      const original = call.getMockImplementation();
      call.mockImplementation((action: string, ...args: unknown[]) => {
        if (action === 'RemoteFeatureFlagController:getState') {
          throw new Error('flags not loaded');
        }
        return original?.(action, ...args);
      });

      await expect(controller.fetchCardLinks()).resolves.toBeUndefined();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
      expect(controller.state.cardLinks).toBeNull();
    });

    it('refreshes the session when a 401 retries the same bearer token', async () => {
      const getBearerToken = jest
        .fn()
        .mockResolvedValueOnce('stale-token')
        .mockResolvedValueOnce('stale-token')
        .mockResolvedValueOnce('fresh-token');
      const { controller, cardService, messenger } = setup({ getBearerToken });
      cardService.getCardLinks
        .mockRejectedValueOnce(apiError(401))
        .mockResolvedValueOnce([link()]);

      await controller.fetchCardLinks();

      expect(messenger.call).toHaveBeenCalledWith(
        'AuthenticationController:refreshCanonicalProfileId',
      );
      expect(cardService.getCardLinks).toHaveBeenNthCalledWith(
        2,
        'fresh-token',
      );
      expect(controller.state.cardLinks).toStrictEqual([link()]);
    });

    it('re-authenticates and retries the same call once on 401', async () => {
      const getBearerToken = jest
        .fn()
        .mockResolvedValueOnce('expired-token')
        .mockResolvedValueOnce('fresh-token');
      const { controller, cardService } = setup({ getBearerToken });
      cardService.getCardLinks
        .mockRejectedValueOnce(apiError(401))
        .mockResolvedValueOnce([link()]);

      await controller.fetchCardLinks();

      expect(cardService.getCardLinks).toHaveBeenNthCalledWith(
        1,
        'expired-token',
      );
      expect(cardService.getCardLinks).toHaveBeenNthCalledWith(
        2,
        'fresh-token',
      );
      expect(controller.state.cardLinks).toStrictEqual([link()]);
    });

    it('keeps existing links when a 401 persists, and never treats it as no card', async () => {
      const existing = [link()];
      const { controller, cardService } = setup({
        state: {
          cardLinks: existing,
          cardLinksFetchedAt: Date.now() - 24 * 60 * 60 * 1000 - 1,
        },
      });
      cardService.getCardLinks.mockRejectedValue(apiError(401));

      await controller.fetchCardLinks();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(2);
      expect(controller.state.cardLinks).toStrictEqual(existing);
    });

    it('reuses a fetch from the last 24 hours', async () => {
      const { controller, cardService } = setup({
        state: { cardLinks: [link()], cardLinksFetchedAt: Date.now() },
      });

      await controller.fetchCardLinks();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
    });

    it('reads again when forced during an in-flight fetch', async () => {
      const { controller, cardService } = setup();
      const pendingGet = deferred<CardLink[]>();
      cardService.getCardLinks
        .mockImplementationOnce(() => pendingGet.promise)
        .mockResolvedValueOnce([]);

      const first = controller.fetchCardLinks();
      await flush();
      const joined = controller.fetchCardLinks();
      const forced = controller.fetchCardLinks({ force: true });

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);

      pendingGet.resolve([]);
      await Promise.all([first, joined, forced]);

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(2);
    });

    it('refetches a stale result, or when forced', async () => {
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000 - 1;
      const stale = setup({
        state: { cardLinks: [link()], cardLinksFetchedAt: dayAgo },
      });
      await stale.controller.fetchCardLinks();
      expect(stale.cardService.getCardLinks).toHaveBeenCalledTimes(1);

      const fresh = setup({
        state: { cardLinks: [link()], cardLinksFetchedAt: Date.now() },
      });
      await fresh.controller.fetchCardLinks({ force: true });
      expect(fresh.cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('does not let an in-flight GET replace a newer write', async () => {
      const { controller, cardService } = setup({
        state: {},
      });
      const stale = deferred<CardLink[]>();
      const current = [
        link({ provider: 'immersve', status: 'active' }),
        link(),
      ];
      cardService.getCardLinks
        .mockImplementationOnce(() => stale.promise)
        .mockResolvedValueOnce(current);

      const pending = controller.fetchCardLinks();
      await flush();
      await controller.recordCardActivated({ provider: 'immersve' });
      stale.resolve([]);
      await pending;

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(2);
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(controller.state.cardLinks).toStrictEqual(current);
    });

    it('keeps the write when the read after it fails', async () => {
      const { controller, cardService } = setup({
        state: {},
      });
      const stale = deferred<CardLink[]>();
      cardService.getCardLinks
        .mockImplementationOnce(() => stale.promise)
        .mockRejectedValueOnce(apiError(503));

      const pending = controller.fetchCardLinks();
      await flush();
      await controller.recordCardActivated({ provider: 'immersve' });
      stale.resolve([]);
      await pending;

      expect(controller.state.cardLinks).toStrictEqual([
        link({ provider: 'immersve', status: 'active' }),
      ]);
      expect(controller.state.cardLinksFetchedAt).toBeNull();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
    });

    it('still stores a GET that overlaps a failed write', async () => {
      const { controller, cardService } = setup();
      const pendingGet = deferred<CardLink[]>();
      const links = [link()];
      cardService.getCardLinks.mockImplementationOnce(() => pendingGet.promise);
      cardService.putCardLink.mockRejectedValueOnce(apiError(503));

      const pending = controller.fetchCardLinks();
      await flush();
      await controller.recordCardActivated({ provider: 'immersve' });
      pendingGet.resolve(links);
      await pending;

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
      expect(controller.state.cardLinks).toStrictEqual(links);
    });

    it('shares one in-flight request between concurrent callers', async () => {
      const { controller, cardService } = setup();

      await Promise.all([
        controller.fetchCardLinks(),
        controller.fetchCardLinks(),
      ]);

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('treats 403 CARD_LINK_CLIENT_NOT_ALLOWED as the flag being off', async () => {
      const { controller, cardService } = setup({
        state: {},
      });
      cardService.getCardLinks.mockRejectedValue(
        apiError(403, { code: 'CARD_LINK_CLIENT_NOT_ALLOWED' }),
      );

      await controller.fetchCardLinks();
      await controller.recordCardActivated({ provider: 'immersve' });
      await controller.fetchCardLinks({ force: true });

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink).not.toHaveBeenCalled();
      expect(controller.state.cardLinks).toBeNull();
      expect(controller.state.cardLinkApiBlocked).toBe(true);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it.each(['not-json', { code: 'OTHER' }, { code: 1 }])(
      'keeps the API on after a 403 with body %p',
      async (body) => {
        const { controller, cardService } = setup();
        cardService.getCardLinks.mockRejectedValue(apiError(403, body));

        await controller.fetchCardLinks();
        await controller.recordCardActivated({ provider: 'immersve' });

        expect(controller.state.cardLinkApiBlocked).toBe(false);
        expect(Logger.error).toHaveBeenCalledTimes(1);
        expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      },
    );

    it('does not report offline or timeout errors', async () => {
      for (const status of [0, 408]) {
        const { controller, cardService } = setup();
        cardService.getCardLinks.mockRejectedValue(apiError(status));
        await controller.fetchCardLinks();
      }
      expect(Logger.error).not.toHaveBeenCalled();

      const { controller, cardService } = setup();
      cardService.getCardLinks.mockRejectedValue(apiError(503));
      await controller.fetchCardLinks();
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('makes no call when Basic Functionality is off', async () => {
      const { controller, cardService, getBearerToken } = setup({
        basicFunctionality: false,
      });

      await controller.fetchCardLinks();
      await controller.recordCardActivated({ provider: 'immersve' });

      expect(getBearerToken).not.toHaveBeenCalled();
      expect(cardService.getCardLinks).not.toHaveBeenCalled();
      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('fetches when the cardLinkApi flag changes', async () => {
      const { cardService, subscriptions } = setup();

      subscriptions['RemoteFeatureFlagController:stateChange']('{}');
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('does not read links when the cardLinkApi flag changes before a wallet exists', async () => {
      const { cardService, subscriptions } = setup({ keyrings: [] });

      subscriptions['RemoteFeatureFlagController:stateChange']('{}');
      await flush();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
    });

    it('ignores a cardLinkApi flag change while a reset is in progress', async () => {
      const { controller, cardService, subscriptions } = setup();

      controller.setResetInProgress(true);
      subscriptions['RemoteFeatureFlagController:stateChange']('{}');
      await flush();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
    });

    it('only reacts to the cardLinkApi flag changing', () => {
      const { selectors } = setup();
      const select = selectors['RemoteFeatureFlagController:stateChange'];
      const key = (cardLinkApi: unknown, cardFeature: unknown = {}) =>
        select({ remoteFeatureFlags: { cardLinkApi, cardFeature } });

      expect(key({ enabled: true })).not.toBe(key({ enabled: false }));
      expect(key(null, { enabled: true })).toBe(key(null, { enabled: false }));
      expect(select({ remoteFeatureFlags: {} })).toBe(JSON.stringify(null));
    });

    it('does not seed when the fetch fails', async () => {
      const { controller, cardService } = setup({
        state: {},
      });
      cardService.getCardLinks.mockRejectedValue(apiError(503));

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
      expect(controller.state.cardLinks).toBeNull();
    });

    it('fetches again when the profile signs in', async () => {
      const { cardService, subscriptions } = setup();

      subscriptions['AuthenticationController:profileSignIn']();
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('reads links again when profile pairing changes a fresh cache', async () => {
      const { controller, cardService, subscriptions } = setup({
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });

      await controller.fetchCardLinks();
      expect(cardService.getCardLinks).not.toHaveBeenCalled();

      subscriptions['AuthenticationController:profileSignIn']();
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('fetches links when the profile becomes signed in', async () => {
      const { cardService, subscriptions } = setup();

      subscriptions['AuthenticationController:stateChange'](true);
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('reads links on sign-in even when the cache is fresh', async () => {
      const { controller, cardService, subscriptions } = setup({
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });

      await controller.fetchCardLinks();
      expect(cardService.getCardLinks).not.toHaveBeenCalled();

      subscriptions['AuthenticationController:stateChange'](true);
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('does not fetch links when the profile signs out', async () => {
      const { cardService, subscriptions } = setup();

      subscriptions['AuthenticationController:stateChange'](false);
      await flush();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
    });

    it('selects isSignedIn from the authentication state', () => {
      const { selectors } = setup();
      const select = selectors['AuthenticationController:stateChange'];

      expect(select({ isSignedIn: true })).toBe(true);
      expect(select({ isSignedIn: false })).toBe(false);
    });

    it('fetches on wallet unlock', async () => {
      const { cardService, subscriptions } = setup();
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);

      subscriptions['KeyringController:unlock']();
      await flush();

      expect(cardService.getCardLinks).toHaveBeenCalledTimes(1);
    });

    it('does not read links on unlock before an HD keyring is stored', async () => {
      const { cardService, subscriptions } = setup({ keyrings: [] });
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);
      (Logger.error as jest.Mock).mockClear();

      subscriptions['KeyringController:unlock']();
      await flush();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
      expect(Logger.error).not.toHaveBeenCalled();
    });
  });

  describe('getBaanxRegistrationReference', () => {
    it('POSTs the registration with the session bearer and returns the reference', async () => {
      const { controller, cardService, messenger } = setup();

      const reference = await controller.getBaanxRegistrationReference();

      expect(reference).toBe(REGISTRATION_REFERENCE);
      expect(messenger.call).toHaveBeenCalledWith(
        'AuthenticationController:getBearerToken',
      );
      expect(cardService.postBaanxRegistration).toHaveBeenCalledWith('token-1');
    });

    it('retries once with a fresh bearer on 401', async () => {
      const getBearerToken = jest
        .fn()
        .mockResolvedValueOnce('expired-token')
        .mockResolvedValueOnce('fresh-token');
      const { controller, cardService } = setup({ getBearerToken });
      cardService.postBaanxRegistration.mockRejectedValueOnce(apiError(401));

      const reference = await controller.getBaanxRegistrationReference();

      expect(reference).toBe(REGISTRATION_REFERENCE);
      expect(cardService.postBaanxRegistration).toHaveBeenNthCalledWith(
        2,
        'fresh-token',
      );
    });

    it.each([
      ['the card-link API flag is off', { flagEnabled: false }],
      ['basic functionality is off', { basicFunctionality: false }],
      ['the card-link API is blocked', { state: { cardLinkApiBlocked: true } }],
    ])('returns undefined without a request when %s', async (_, options) => {
      const { controller, cardService, getBearerToken } = setup(options);

      const reference = await controller.getBaanxRegistrationReference();

      expect(reference).toBeUndefined();
      expect(getBearerToken).not.toHaveBeenCalled();
      expect(cardService.postBaanxRegistration).not.toHaveBeenCalled();
    });

    it.each([
      ['there is no session', 'bearer'],
      ['the request is offline', apiError(0)],
      ['the session stays rejected', apiError(401)],
      ['the profile is erased', apiError(410)],
      ['the response is malformed', apiError(200, 'Expected a reference')],
    ])('returns undefined when %s', async (_, failure) => {
      const getBearerToken =
        failure === 'bearer'
          ? jest.fn().mockRejectedValue(new Error('Not signed in'))
          : jest.fn().mockResolvedValue('token-1');
      const { controller, cardService } = setup({ getBearerToken });
      if (failure !== 'bearer') {
        cardService.postBaanxRegistration.mockRejectedValue(failure);
      }

      await expect(
        controller.getBaanxRegistrationReference(),
      ).resolves.toBeUndefined();
    });

    it('blocks the card-link API when the client is not allowed', async () => {
      const { controller, cardService } = setup();
      cardService.postBaanxRegistration.mockRejectedValue(
        apiError(403, { code: 'CARD_LINK_CLIENT_NOT_ALLOWED' }),
      );

      const reference = await controller.getBaanxRegistrationReference();

      expect(reference).toBeUndefined();
      expect(controller.state.cardLinkApiBlocked).toBe(true);
    });
  });

  describe('backfilling a restored session', () => {
    const sessionHome = (
      overrides: Partial<CardControllerState> = {},
    ): Partial<CardControllerState> => ({
      isAuthenticated: true,
      activeProviderId: 'baanx',
      cardLinks: [],
      cardLinksFetchedAt: Date.now(),
      cardHomeDataStatus: 'success',
      cardHomeDataFetchedThisSession: true,
      cardHomeData: {
        card: { id: 'card-1' },
        account: { verificationStatus: 'VERIFIED' },
        primaryFundingAsset: { walletAddress: SELECTED_ADDRESS },
      } as unknown as CardControllerState['cardHomeData'],
      ...overrides,
    });

    const storedTokens = {
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
      cardholderAccountId: 'holder-1',
      accountAddress: SELECTED_ADDRESS,
      profileId: SESSION_PROFILE,
    };

    beforeEach(() => {
      defaultBearer = SESSION_BEARER;
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(storedTokens);
    });

    afterEach(() => {
      defaultBearer = 'token-1';
      jest.restoreAllMocks();
    });

    it('writes the active link once, with the funding wallet and cardholder id', async () => {
      const { controller, cardService } = setup({ state: sessionHome() });

      await controller.fetchCardLinks();
      await controller.fetchCardLinks();

      expect(cardService.getCardLinks).not.toHaveBeenCalled();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        {
          status: 'active',
          providerCardholderId: 'holder-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
      expect(mockTrackEvent.mock.calls[0][0].properties).toStrictEqual({
        provider: 'baanx',
        outcome: 'written',
        source: 'session',
        change: 'created',
      });
    });

    it('writes onboarding when the session has no card and is not verified', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          cardHomeData: {
            card: null,
            account: { verificationStatus: 'PENDING' },
            primaryFundingAsset: { walletAddress: SELECTED_ADDRESS },
          } as unknown as CardControllerState['cardHomeData'],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        {
          status: 'onboarding',
          providerCardholderId: 'holder-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
    });

    it('uses the Immersve token address and omits a wallet that is not on this device', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          activeProviderId: 'immersve',
          cardHomeData: {
            card: { id: 'card-1' },
            primaryFundingAsset: { walletAddress: '0xnotowned' },
          } as unknown as CardControllerState['cardHomeData'],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        {
          status: 'active',
          providerCardholderId: 'holder-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
    });

    it('omits linkedAccountRef when the Baanx funding wallet is not on this device', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          cardHomeData: {
            card: { id: 'card-1' },
            primaryFundingAsset: { walletAddress: '0xnotowned' },
          } as unknown as CardControllerState['cardHomeData'],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', providerCardholderId: 'holder-1' },
        SESSION_BEARER,
      );
    });

    it('upgrades an onboarding row to active and keeps its account ref', async () => {
      const { controller, cardService, signPersonalMessage } = setup({
        keyrings: [{ type: 'Ledger Hardware', accounts: [SELECTED_ADDRESS] }],
        state: sessionHome({
          cardLinks: [
            link({
              status: 'onboarding',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        }),
      });

      await controller.fetchCardLinks();

      expect(signPersonalMessage).not.toHaveBeenCalled();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', providerCardholderId: 'holder-1' },
        SESSION_BEARER,
      );
      expect(mockTrackEvent.mock.calls[0][0].properties).toStrictEqual({
        provider: 'baanx',
        outcome: 'written',
        source: 'session',
        change: 'upgraded',
      });
    });

    it('attaches an account ref when upgrading a row that has none', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          cardLinks: [link({ status: 'onboarding', linkedAccountRef: null })],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        {
          status: 'active',
          providerCardholderId: 'holder-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
    });

    it('leaves an active row alone when home data has no card', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          cardLinks: [link({ status: 'active' })],
          cardHomeData: {
            card: null,
            account: { verificationStatus: 'PENDING' },
          } as unknown as CardControllerState['cardHomeData'],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('leaves an onboarding row alone when the provider has not reported a card', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({
          cardLinks: [link({ status: 'onboarding' })],
          cardHomeData: {
            card: null,
            account: { verificationStatus: 'PENDING' },
          } as unknown as CardControllerState['cardHomeData'],
        }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('leaves a closed row alone', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({ cardLinks: [link({ status: 'closed' })] }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('skips when the provider session is logged out', async () => {
      const { controller, cardService } = setup({
        state: sessionHome({ isAuthenticated: false }),
      });

      await controller.fetchCardLinks();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('skips when cardLinkApi is off', async () => {
      const getCardHomeData = jest.fn().mockResolvedValue({
        card: { id: 'card-1' },
        account: { verificationStatus: 'VERIFIED' },
        primaryFundingAsset: { walletAddress: SELECTED_ADDRESS },
      });
      const { controller, cardService } = setup({
        flagEnabled: false,
        provider: {
          getCardHomeData,
          validateTokens: jest.fn().mockReturnValue('valid'),
        },
        state: sessionHome({
          cardLinks: null,
          cardLinksFetchedAt: null,
        }),
      });

      await controller.fetchCardHomeData({ force: true });

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('retries a failed write and does not retry a 400', async () => {
      const { controller, cardService } = setup({ state: sessionHome() });
      cardService.putCardLink.mockRejectedValueOnce(apiError(503));

      await controller.fetchCardLinks();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);

      await controller.fetchCardLinks();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);

      const rejected = setup({
        state: sessionHome({ cardLinks: [], cardLinksFetchedAt: Date.now() }),
      });
      rejected.cardService.putCardLink.mockRejectedValue(apiError(400));
      await rejected.controller.fetchCardLinks();
      await rejected.controller.fetchCardLinks();

      expect(rejected.cardService.putCardLink).toHaveBeenCalledTimes(1);
    });

    it('does not sign a hardware wallet', async () => {
      const { controller, cardService, signPersonalMessage } = setup({
        keyrings: [{ type: 'Ledger Hardware', accounts: [SELECTED_ADDRESS] }],
        state: sessionHome({ activeProviderId: 'immersve' }),
      });

      await controller.fetchCardLinks();

      expect(signPersonalMessage).not.toHaveBeenCalled();
      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        {
          status: 'active',
          providerCardholderId: 'holder-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
    });

    it('retries a rejected write after logout', async () => {
      const { controller, cardService } = setup({ state: sessionHome() });
      cardService.putCardLink.mockRejectedValue(apiError(400));
      jest.spyOn(CardTokenStore, 'remove').mockResolvedValue(true);

      await controller.fetchCardLinks();
      await controller.logout();
      (
        controller as unknown as {
          update: (fn: (state: CardControllerState) => void) => void;
        }
      ).update((state) => {
        Object.assign(state, sessionHome());
      });
      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
    });

    it('retries a rejected write after resetAll', async () => {
      const { controller, cardService } = setup({ state: sessionHome() });
      cardService.putCardLink.mockRejectedValue(apiError(400));
      jest.spyOn(CardTokenStore, 'remove').mockResolvedValue(true);

      await controller.fetchCardLinks();
      await controller.resetAll();
      (
        controller as unknown as {
          update: (fn: (state: CardControllerState) => void) => void;
        }
      ).update((state) => {
        Object.assign(state, sessionHome());
      });
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(storedTokens);
      await controller.fetchCardLinks();

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
    });
  });

  describe('recording a created card', () => {
    const created = { cardId: 'card-1' };
    const storedTokens = {
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
      cardholderAccountId: 'holder-1',
      accountAddress: SELECTED_ADDRESS,
      profileId: SESSION_PROFILE,
    };

    beforeEach(() => {
      defaultBearer = SESSION_BEARER;
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(storedTokens);
    });

    afterEach(() => {
      defaultBearer = 'token-1';
      jest.restoreAllMocks();
    });

    it('writes an active link without an account ref when the card is created', async () => {
      const createCard = jest.fn().mockResolvedValue(created);
      const { controller, cardService, signPersonalMessage } = setup({
        provider: {
          createCard,
          validateTokens: jest.fn().mockReturnValue('valid'),
        },
        state: { activeProviderId: 'immersve' },
      });

      await expect(controller.createCard('fs-1')).resolves.toStrictEqual(
        created,
      );
      await flush();

      expect(signPersonalMessage).not.toHaveBeenCalled();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        { status: 'active', providerCardholderId: 'holder-1' },
        SESSION_BEARER,
      );
    });

    it('writes an active link when the card already exists and still throws', async () => {
      const conflict = new CardProviderError(
        CardProviderErrorCode.Conflict,
        'exists',
      );
      const createCard = jest.fn().mockRejectedValue(conflict);
      const { controller, cardService } = setup({
        provider: {
          createCard,
          validateTokens: jest.fn().mockReturnValue('valid'),
        },
        state: { activeProviderId: 'immersve' },
      });

      await expect(controller.createCard('fs-1')).rejects.toBe(conflict);
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        { status: 'active', providerCardholderId: 'holder-1' },
        SESSION_BEARER,
      );
    });

    it('does not write when card creation fails', async () => {
      const createCard = jest.fn().mockRejectedValue(new Error('upstream'));
      const { controller, cardService } = setup({
        provider: {
          createCard,
          validateTokens: jest.fn().mockReturnValue('valid'),
        },
        state: { activeProviderId: 'immersve' },
      });

      await expect(controller.createCard('fs-1')).rejects.toThrow('upstream');
      await flush();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('does not write when cardLinkApi is off', async () => {
      const createCard = jest.fn().mockResolvedValue(created);
      const { controller, cardService } = setup({
        flagEnabled: false,
        provider: {
          createCard,
          validateTokens: jest.fn().mockReturnValue('valid'),
        },
        state: { activeProviderId: 'immersve' },
      });

      await expect(controller.createCard('fs-1')).resolves.toStrictEqual(
        created,
      );
      await flush();

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });
  });

  describe('milestone writes', () => {
    /** The card session was signed in under the profile the bearer names. */
    const ownSession = (tokens: Record<string, unknown> = {}) => {
      jest
        .spyOn(CardTokenStore, 'get')
        .mockResolvedValue({ ...tokens, profileId: SESSION_PROFILE } as never);
      return { getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER) };
    };

    it('records Immersve onboarding with providerCardholderId and linkedAccountRef', async () => {
      const { controller, cardService } = setup(ownSession());

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: 'chacc-1',
      });

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        {
          status: 'onboarding',
          providerCardholderId: 'chacc-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
      const [, body] = cardService.putCardLink.mock.calls[0];
      expect(body).not.toHaveProperty('cardholderId');
    });

    it('reads the cardholder ID from the token store when none is given', async () => {
      const { controller, cardService } = setup(
        ownSession({ cardholderAccountId: 'chacc-stored' }),
      );

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });
      await controller.recordCardActivated({ provider: 'immersve' });

      expect(CardTokenStore.get).toHaveBeenCalledWith('immersve');
      const bodies = cardService.putCardLink.mock.calls.map(([, b]) => b);
      expect(bodies[0]).toMatchObject({ providerCardholderId: 'chacc-stored' });
      expect(bodies[1]).toMatchObject({ providerCardholderId: 'chacc-stored' });
    });

    it('still writes when the token store cannot be read', async () => {
      const { controller, cardService } = setup();
      jest
        .spyOn(CardTokenStore, 'get')
        .mockRejectedValue(new Error('keychain'));

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        { status: 'active' },
        'token-1',
      );
    });

    it('records the Immersve card as active with a status-only body', async () => {
      const { controller, cardService } = setup();

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        { status: 'active' },
        'token-1',
      );
    });

    it('records a passwordless Baanx login as active when it completes', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: '',
        otpCode: '123456',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('writes an active Baanx link after a verified external session', async () => {
      const { controller, cardService } = setup({
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      jest.spyOn(controller, 'validateAndRefreshSession').mockResolvedValue({
        isAuthenticated: true,
      });
      jest
        .spyOn(controller, 'fetchCardHomeData')
        .mockImplementation(async () => {
          (
            controller as unknown as {
              update: (fn: (state: { cardHomeData: unknown }) => void) => void;
            }
          ).update((state) => {
            state.cardHomeData = {
              account: { verificationStatus: 'VERIFIED' },
            };
          });
        });

      await controller.syncSessionAfterExternalAuth();
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('writes a Baanx onboarding link after an unverified external session', async () => {
      const { controller, cardService } = setup({
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      jest.spyOn(controller, 'validateAndRefreshSession').mockResolvedValue({
        isAuthenticated: true,
      });
      jest.spyOn(controller, 'fetchCardHomeData').mockResolvedValue(undefined);

      await controller.syncSessionAfterExternalAuth();
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'onboarding', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('records a Baanx login as active when it completes', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('records a Baanx login as onboarding when the session still needs onboarding', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: false,
        onboardingRequired: { sessionId: 'u-1', phase: 'PHONE_NUMBER' },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'onboarding', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('does not move linkedAccountRef to a non-cardholder account on Baanx login', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: {
          cardLinks: [link({ linkedAccountRef: refFor(CARDHOLDER_ADDRESS) })],
        },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active' },
        'token-1',
      );
    });

    it('does not attach a ref from a login queued behind a write that stored one', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: { cardLinks: [], cardLinksFetchedAt: Date.now() },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);
      let finishFirst!: (value: CardLink) => void;
      cardService.putCardLink.mockImplementationOnce(
        () =>
          new Promise<CardLink>((resolve) => {
            finishFirst = resolve;
          }),
      );
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      const first = controller.recordProviderOnboardingStarted({
        provider: 'baanx',
        address: SELECTED_ADDRESS,
      });
      await flush();
      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      finishFirst(link({ linkedAccountRef: refFor(CARDHOLDER_ADDRESS) }));
      await first;
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
      expect(cardService.putCardLink).toHaveBeenLastCalledWith(
        'baanx',
        { status: 'active' },
        'token-1',
      );
    });

    it('reads the newest row for the provider when deciding the login account', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: {
          cardLinks: [
            link({ updatedAt: '2026-09-01T00:00:00.000Z' }),
            link({
              updatedAt: '2026-09-02T00:00:00.000Z',
              linkedAccountRef: refFor(CARDHOLDER_ADDRESS),
            }),
          ],
          cardLinksFetchedAt: Date.now(),
        },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active' },
        'token-1',
      );
    });

    it('ignores a newer row from another provider when deciding the login account', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: {
          cardLinks: [
            link({
              provider: 'immersve',
              updatedAt: '2026-09-02T00:00:00.000Z',
            }),
            link({
              updatedAt: '2026-09-01T00:00:00.000Z',
              linkedAccountRef: refFor(CARDHOLDER_ADDRESS),
            }),
          ],
          cardLinksFetchedAt: Date.now(),
        },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active' },
        'token-1',
      );
    });

    it('sends no linkedAccountRef on Baanx login while links are not loaded', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: { cardLinks: null },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active' },
        'token-1',
      );
    });

    it('sends linkedAccountRef on Baanx login when the fresh link has none', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
        state: {
          cardLinks: [link({ linkedAccountRef: null })],
          cardLinksFetchedAt: Date.now(),
        },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'baanx',
        { status: 'active', linkedAccountRef: refFor(SELECTED_ADDRESS) },
        'token-1',
      );
    });

    it('does not block a Baanx login when the write fails', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller, cardService } = setup({
        provider: { submitCredentials },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      cardService.putCardLink.mockRejectedValue(apiError(500));
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };

      const result = await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();

      expect(result.done).toBe(true);
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalled();
    });

    it('records activation with the address and cardholder ID', async () => {
      const { controller, cardService } = setup(ownSession());

      await controller.recordCardActivated({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: 'chacc-1',
      });

      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        {
          status: 'active',
          providerCardholderId: 'chacc-1',
          linkedAccountRef: refFor(SELECTED_ADDRESS),
        },
        SESSION_BEARER,
      );
    });

    it('runs writes for one provider in order, so a slow onboarding write cannot replace active', async () => {
      const { controller, cardService } = setup();
      let finishOnboarding!: (value: CardLink) => void;
      cardService.putCardLink.mockImplementationOnce(
        () =>
          new Promise<CardLink>((resolve) => {
            finishOnboarding = resolve;
          }),
      );

      const onboarding = controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });
      const activated = controller.recordCardActivated({
        provider: 'immersve',
      });
      await flush();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);

      finishOnboarding(link({ provider: 'immersve', status: 'onboarding' }));
      await Promise.all([onboarding, activated]);

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
      expect(
        cardService.putCardLink.mock.calls.map(([, body]) => body.status),
      ).toStrictEqual(['onboarding', 'active']);
      expect(controller.state.cardLinks).toStrictEqual([
        link({ provider: 'immersve', status: 'active' }),
      ]);
    });

    it('resolves without throwing when a write fails', async () => {
      const { controller, cardService } = setup();
      cardService.putCardLink.mockRejectedValue(new Error('network down'));

      await expect(
        controller.recordCardActivated({ provider: 'immersve' }),
      ).resolves.toBeUndefined();
      expect(Logger.error).toHaveBeenCalled();
    });

    it('logs a 400 and does not retry it', async () => {
      const { controller, cardService } = setup();
      cardService.putCardLink.mockRejectedValue(apiError(400));

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('retries a write once after a 401', async () => {
      const { controller, cardService } = setup();
      cardService.putCardLink.mockRejectedValueOnce(apiError(401));

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
    });

    it('omits a field longer than 128 characters instead of sending a 400', async () => {
      const { controller, cardService } = setup();

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: 'x'.repeat(129),
      });

      const [, body] = cardService.putCardLink.mock.calls[0];
      expect(body).not.toHaveProperty('providerCardholderId');
    });

    it('omits an empty field and sends one of exactly 128 characters', async () => {
      const { controller, cardService } = setup(ownSession());

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: '',
      });
      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: 'x'.repeat(128),
      });

      const [[, emptyBody], [, maxBody]] = cardService.putCardLink.mock.calls;
      expect(emptyBody).not.toHaveProperty('providerCardholderId');
      expect(maxBody).toHaveProperty('providerCardholderId', 'x'.repeat(128));
    });

    it('sends nothing when cardLinkApiEnabled is off', async () => {
      const { controller, cardService } = setup({ flagEnabled: false });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
        providerCardholderId: 'chacc-1',
      });
      await controller.recordCardActivated({ provider: 'immersve' });
      await controller.recordProviderLogin({
        provider: 'baanx',
        phase: 'active',
        address: SELECTED_ADDRESS,
      });

      expect(cardService.putCardLink).not.toHaveBeenCalled();
    });

    it('replaces the stored row for the provider with the returned row', async () => {
      const { controller } = setup({
        state: {
          cardLinks: [
            link({ provider: 'immersve', status: 'onboarding' }),
            link({ provider: 'baanx', status: 'closed' }),
          ],
        },
      });

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(controller.state.cardLinks).toStrictEqual([
        link({ provider: 'baanx', status: 'closed' }),
        link({ provider: 'immersve', status: 'active' }),
      ]);
    });
  });

  it('drops a GET that was in flight when the wallet was reset and reads again afterwards', async () => {
    const { controller, cardService } = setup();
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);
    let finishOldGet!: (links: CardLink[]) => void;
    cardService.getCardLinks
      .mockImplementationOnce(
        () =>
          new Promise<CardLink[]>((resolve) => {
            finishOldGet = resolve;
          }),
      )
      .mockResolvedValueOnce([]);

    const oldFetch = controller.fetchCardLinks();
    await flush();
    await controller.resetAll();
    const newFetch = controller.fetchCardLinks();
    finishOldGet([link({ provider: 'immersve' })]);
    await Promise.all([oldFetch, newFetch]);

    expect(cardService.getCardLinks).toHaveBeenCalledTimes(2);
    expect(controller.state.cardLinks).toStrictEqual([]);
  });

  it('does not run a write that was queued before the wallet was reset', async () => {
    const { controller, cardService } = setup();
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);
    let finishFirstWrite!: (value: CardLink) => void;
    cardService.putCardLink.mockImplementationOnce(
      () =>
        new Promise<CardLink>((resolve) => {
          finishFirstWrite = resolve;
        }),
    );

    const first = controller.recordCardActivated({ provider: 'immersve' });
    const queued = controller.recordProviderOnboardingStarted({
      provider: 'immersve',
      address: SELECTED_ADDRESS,
    });
    await flush();
    await controller.resetAll();
    finishFirstWrite(link({ provider: 'immersve', status: 'active' }));
    await Promise.all([first, queued]);

    expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
    expect(controller.state.cardLinks).toBeNull();
  });

  describe('findLinkedAccountAddress', () => {
    it('returns the account whose hash matches the routable link', async () => {
      const { controller } = setup({
        state: {
          cardLinks: [
            link({
              provider: 'immersve',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await controller.findLinkedAccountAddress()).toBe(
        SELECTED_ADDRESS,
      );
    });

    it('returns null when no account matches', async () => {
      const { controller } = setup({
        state: {
          cardLinks: [link({ linkedAccountRef: refFor(CARDHOLDER_ADDRESS) })],
        },
      });

      expect(await controller.findLinkedAccountAddress()).toBeNull();
    });

    it('ignores a closed row', async () => {
      const { controller } = setup({
        state: {
          cardLinks: [
            link({
              status: 'closed',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await controller.findLinkedAccountAddress()).toBeNull();
    });

    it('returns null when cardLinkApi is off', async () => {
      const { controller } = setup({
        flagEnabled: false,
        state: {
          cardLinks: [link({ linkedAccountRef: refFor(SELECTED_ADDRESS) })],
        },
      });

      expect(await controller.findLinkedAccountAddress()).toBeNull();
    });
  });

  describe('resolveSignIn with a card link', () => {
    const immersveForGb = {
      cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
      cardImmersveCountries: ['GB'],
    };
    const ukSignInRouting = {
      cardUkMigrationSignInRouting: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    };

    const resolve = (controller: CardController, country = 'US') =>
      controller.resolveSignIn({
        country,
        candidateAddresses: [SELECTED_ADDRESS],
        deviceAddresses: [SELECTED_ADDRESS],
      });

    it('resolves an Immersve link to SIWE for the linked account', async () => {
      const { controller } = setup({
        remoteFeatureFlags: immersveForGb,
        state: {
          cardLinks: [
            link({ provider: 'baanx', status: 'closed' }),
            link({
              provider: 'immersve',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await resolve(controller, 'GB')).toStrictEqual({
        kind: 'wallet',
        option: { providerId: 'immersve', method: 'siwe' },
        address: SELECTED_ADDRESS,
        source: 'card_link',
      });
    });

    it('looks up candidate accounts when the linked account is not on this device', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const { controller } = setup({
        remoteFeatureFlags: { ...immersveForGb, ...ukSignInRouting },
        provider: { lookupAccount },
        state: {
          cardLinks: [
            link({
              provider: 'immersve',
              linkedAccountRef: refFor(CARDHOLDER_ADDRESS),
            }),
          ],
        },
      });

      expect(await resolve(controller, 'GB')).toStrictEqual({
        kind: 'wallet',
        option: { providerId: 'immersve', method: 'siwe' },
        address: SELECTED_ADDRESS,
        source: 'lookup',
      });
      expect(lookupAccount).toHaveBeenCalledWith(SELECTED_ADDRESS);
    });

    it('ignores a link for a provider the country does not offer', async () => {
      const { controller } = setup({
        state: {
          cardLinks: [
            link({
              provider: 'immersve',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await resolve(controller)).toStrictEqual({
        kind: 'email',
        option: { providerId: 'baanx', method: 'email_password' },
      });
    });

    it('keeps a local sign-in record ahead of the stored link', async () => {
      const { controller } = setup({
        remoteFeatureFlags: { ...immersveForGb, ...ukSignInRouting },
        state: {
          signInLink: {
            providerId: 'immersve',
            status: 'linked',
            address: SELECTED_ADDRESS,
            updatedAt: Date.now(),
          },
          cardLinks: [
            link({
              provider: 'baanx',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await resolve(controller, 'GB')).toMatchObject({
        kind: 'wallet',
        source: 'record',
        address: SELECTED_ADDRESS,
      });
    });

    it('resolves a Baanx link to Baanx email login', async () => {
      const { controller } = setup({
        state: { cardLinks: [link({ provider: 'baanx' })] },
      });

      expect(await resolve(controller)).toStrictEqual({
        kind: 'email',
        option: { providerId: 'baanx', method: 'email_password' },
      });
    });

    it('does not force Baanx email login in an Immersve country', async () => {
      const lookupAccount = jest.fn();
      const { controller } = setup({
        remoteFeatureFlags: immersveForGb,
        provider: { lookupAccount },
        state: { cardLinks: [link({ provider: 'baanx' })] },
      });

      expect(await resolve(controller, 'GB')).toStrictEqual({
        kind: 'unresolved',
        options: [
          { providerId: 'immersve', method: 'siwe' },
          { providerId: 'baanx', method: 'email_password' },
        ],
        reason: 'no_match',
      });
      expect(lookupAccount).not.toHaveBeenCalled();
    });

    it('looks up the Immersve wallet when a Baanx link is in an Immersve country', async () => {
      const lookupAccount = jest.fn().mockResolvedValue('found');
      const { controller } = setup({
        remoteFeatureFlags: { ...immersveForGb, ...ukSignInRouting },
        provider: { lookupAccount },
        state: { cardLinks: [link({ provider: 'baanx' })] },
      });

      expect(await resolve(controller, 'GB')).toStrictEqual({
        kind: 'wallet',
        option: { providerId: 'immersve', method: 'siwe' },
        address: SELECTED_ADDRESS,
        source: 'lookup',
      });
      expect(lookupAccount).toHaveBeenCalledWith(SELECTED_ADDRESS);
    });

    it('ignores the link when cardLinkApi is off', async () => {
      const { controller } = setup({
        flagEnabled: false,
        state: {
          cardLinks: [
            link({
              provider: 'immersve',
              linkedAccountRef: refFor(SELECTED_ADDRESS),
            }),
          ],
        },
      });

      expect(await resolve(controller)).not.toMatchObject({
        source: 'card_link',
      });
    });
  });

  describe('Card Link Missed At Login', () => {
    const loginBaanx = async (state: Partial<CardControllerState>) => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller } = setup({ provider: { submitCredentials }, state });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'email_password' },
        _metadata: {},
      };
      await controller.submitCredentials({
        type: 'email_password',
        email: 'e',
        password: 'p',
      });
      await flush();
    };

    const missedEvents = () =>
      mockTrackEvent.mock.calls.filter(
        ([event]) => event.name === 'Card Link Missed At Login',
      );

    it('tracks a Baanx login when the read returned no links', async () => {
      await loginBaanx({ cardLinks: [] });

      expect(missedEvents()).toHaveLength(1);
      expect(missedEvents()[0][0].properties).toStrictEqual({
        provider: 'baanx',
      });
    });

    it('does not track when links were never fetched', async () => {
      await loginBaanx({ cardLinks: null });

      expect(missedEvents()).toHaveLength(0);
    });

    it('does not track when the profile already has a link', async () => {
      await loginBaanx({ cardLinks: [link()] });

      expect(missedEvents()).toHaveLength(0);
    });

    it('tracks an Immersve SIWE login when the read returned no links', async () => {
      const submitCredentials = jest.fn().mockResolvedValue({
        done: true,
        tokenSet: {
          accessToken: 'at',
          accessTokenExpiresAt: Date.now() + 60_000,
          location: 'international',
        },
      });
      const { controller } = setup({
        provider: { submitCredentials },
        state: { cardLinks: [], activeProviderId: 'immersve' },
      });
      jest.spyOn(CardTokenStore, 'set').mockResolvedValue(true);
      (controller as unknown as { currentSession: unknown }).currentSession = {
        id: 's',
        currentStep: { type: 'siwe' },
        _metadata: { address: SELECTED_ADDRESS },
      };
      await controller.submitCredentials({ type: 'siwe', signature: 'sig' });
      await flush();

      expect(missedEvents()).toHaveLength(1);
      expect(missedEvents()[0][0].properties).toStrictEqual({
        provider: 'immersve',
      });
    });
  });

  it('clears card links on resetAll', async () => {
    const { controller } = setup({
      state: {
        cardLinks: [link()],
        cardLinksFetchedAt: Date.now(),
      },
    });
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue(null);

    await controller.resetAll();

    expect(controller.state.cardLinks).toBeNull();
    expect(controller.state.cardLinksFetchedAt).toBeNull();
  });

  it('keeps card links out of state logs', () => {
    const { controller } = setup({
      state: { cardLinks: [link({ linkedAccountRef: '0xsecret' })] },
    });

    const logged = deriveStateFromMetadata(
      controller.state,
      controller.metadata,
      'includeInStateLogs',
    );

    expect(logged).not.toHaveProperty('cardLinks');
    expect(logged).toMatchObject({
      cardLinkApiBlocked: false,
    });
    expect(controller.metadata.cardLinks).toStrictEqual({
      persist: true,
      includeInDebugSnapshot: false,
      includeInStateLogs: false,
      usedInUi: true,
    });
  });

  describe('wallet proof', () => {
    const profileId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const signature = `0x${'ab'.repeat(65)}`;
    const bearer = `e30.${Buffer.from(JSON.stringify({ sub: profileId })).toString('base64url')}.sig`;

    it('sends a signed proof when onboarding starts on a Card screen', async () => {
      const signPersonalMessage = jest.fn().mockResolvedValue(signature);
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage,
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(signPersonalMessage).toHaveBeenCalledWith({
        data: expect.stringMatching(/^0x/),
        from: SELECTED_ADDRESS,
      });
      expect(cardService.putCardLink).toHaveBeenCalledWith(
        'immersve',
        expect.objectContaining({
          walletProof: expect.objectContaining({
            signature,
            message: expect.stringContaining(`Profile: ${profileId}`),
          }),
        }),
        bearer,
      );
      const body = (cardService.putCardLink as jest.Mock).mock.calls[0][1] as {
        walletProof: { message: string };
      };
      expect(body.walletProof.message).toContain(
        `Address: ${SELECTED_ADDRESS.toLowerCase()}`,
      );
    });

    it('skips the proof for a hardware wallet outside a Card screen', async () => {
      const signPersonalMessage = jest.fn().mockResolvedValue(signature);
      const { controller } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage,
        keyrings: [{ type: 'Ledger Hardware', accounts: [SELECTED_ADDRESS] }],
      });

      await controller.recordProviderLogin({
        provider: 'immersve',
        phase: 'active',
        address: SELECTED_ADDRESS,
      });

      expect(signPersonalMessage).not.toHaveBeenCalled();
    });

    it('writes the link without the proof when the signature is rejected', async () => {
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage: jest.fn().mockResolvedValue(signature),
      });
      cardService.putCardLink
        .mockRejectedValueOnce(apiError(400))
        .mockImplementationOnce(async (providerId, body) =>
          link({
            provider: providerId,
            status: body.status as CardLink['status'],
          }),
        );

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(cardService.putCardLink).toHaveBeenCalledTimes(2);
      expect(cardService.putCardLink.mock.calls[1][1]).not.toHaveProperty(
        'walletProof',
      );
      expect(controller.state.cardLinks).toEqual([
        expect.objectContaining({ provider: 'immersve', status: 'onboarding' }),
      ]);
    });

    it('writes the link without a proof when signing is cancelled', async () => {
      const signPersonalMessage = jest
        .fn()
        .mockRejectedValue(new Error('User rejected'));
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage,
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(signPersonalMessage).toHaveBeenCalled();
      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink.mock.calls[0][1]).not.toHaveProperty(
        'walletProof',
      );
      expect(controller.state.cardLinks).toEqual([
        expect.objectContaining({ provider: 'immersve', status: 'onboarding' }),
      ]);
    });

    it('omits a signature that is not 65 bytes of hex', async () => {
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage: jest.fn().mockResolvedValue('0x1234'),
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink.mock.calls[0][1]).not.toHaveProperty(
        'walletProof',
      );
    });

    it('does not sign when the bearer token has no profile id', async () => {
      const signPersonalMessage = jest.fn().mockResolvedValue(signature);
      const token = `e30.${Buffer.from(JSON.stringify({ sub: '' })).toString('base64url')}.sig`;
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(token),
        signPersonalMessage,
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(signPersonalMessage).not.toHaveBeenCalled();
      expect(cardService.putCardLink.mock.calls[0][1]).not.toHaveProperty(
        'walletProof',
      );
    });

    it('does not retry without the proof when the write fails for another reason', async () => {
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage: jest.fn().mockResolvedValue(signature),
      });
      cardService.putCardLink.mockRejectedValue(apiError(500));

      await expect(
        controller.recordProviderOnboardingStarted({
          provider: 'immersve',
          address: SELECTED_ADDRESS,
        }),
      ).resolves.toBeUndefined();

      expect(cardService.putCardLink).toHaveBeenCalledTimes(1);
      expect(cardService.putCardLink.mock.calls[0][1]).toHaveProperty(
        'walletProof',
      );
    });

    it('never signs a Baanx card link', async () => {
      const signPersonalMessage = jest.fn().mockResolvedValue(signature);
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(bearer),
        signPersonalMessage,
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'baanx',
        address: SELECTED_ADDRESS,
      });

      expect(signPersonalMessage).not.toHaveBeenCalled();
      expect(cardService.putCardLink.mock.calls[0][1]).not.toHaveProperty(
        'walletProof',
      );
    });
  });

  describe('cardholder id from a session signed in under another profile', () => {
    const signature = `0x${'ab'.repeat(65)}`;
    const session = (profileId?: string) =>
      jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
        accessToken: 'at',
        accessTokenExpiresAt: Date.now() + 60_000,
        location: 'international',
        cardholderAccountId: 'holder-1',
        ...(profileId ? { profileId } : {}),
      });
    const bodies = (cardService: { putCardLink: jest.Mock }) =>
      cardService.putCardLink.mock.calls.map(([, body]) => body);

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('omits the cardholder id without a wallet proof', async () => {
      session('profile-old');
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER),
      });

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(bodies(cardService)).toStrictEqual([{ status: 'active' }]);
    });

    it('omits the cardholder id when the session has no profile tag', async () => {
      session();
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER),
      });

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(bodies(cardService)).toStrictEqual([{ status: 'active' }]);
    });

    it('omits the cardholder id when there is no bearer to compare', async () => {
      session(SESSION_PROFILE);
      const { controller, cardService } = setup({
        getBearerToken: jest
          .fn()
          .mockRejectedValueOnce(new Error('signed out'))
          .mockResolvedValue(SESSION_BEARER),
      });

      await controller.recordCardActivated({ provider: 'immersve' });

      expect(bodies(cardService)[0]).not.toHaveProperty('providerCardholderId');
    });

    it('keeps the cardholder id when a wallet proof is attached', async () => {
      session('profile-old');
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER),
        signPersonalMessage: jest.fn().mockResolvedValue(signature),
      });

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(bodies(cardService)[0]).toMatchObject({
        providerCardholderId: 'holder-1',
        walletProof: expect.objectContaining({ signature }),
      });
    });

    it('drops the cardholder id with a rejected proof when retrying', async () => {
      session('profile-old');
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER),
        signPersonalMessage: jest.fn().mockResolvedValue(signature),
      });
      cardService.putCardLink
        .mockRejectedValueOnce(apiError(400))
        .mockImplementationOnce(async (providerId, body) =>
          link({
            provider: providerId,
            status: body.status as CardLink['status'],
          }),
        );

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(bodies(cardService)[1]).not.toHaveProperty('walletProof');
      expect(bodies(cardService)[1]).not.toHaveProperty('providerCardholderId');
    });

    it("keeps the cardholder id on the retry for the session's own profile", async () => {
      session(SESSION_PROFILE);
      const { controller, cardService } = setup({
        getBearerToken: jest.fn().mockResolvedValue(SESSION_BEARER),
        signPersonalMessage: jest.fn().mockResolvedValue(signature),
      });
      cardService.putCardLink
        .mockRejectedValueOnce(apiError(400))
        .mockImplementationOnce(async (providerId, body) =>
          link({
            provider: providerId,
            status: body.status as CardLink['status'],
          }),
        );

      await controller.recordProviderOnboardingStarted({
        provider: 'immersve',
        address: SELECTED_ADDRESS,
      });

      expect(bodies(cardService)[1]).toMatchObject({
        providerCardholderId: 'holder-1',
      });
      expect(bodies(cardService)[1]).not.toHaveProperty('walletProof');
    });
  });
});

describe('US migration sign-in and issuance', () => {
  const moneyAssetId = `eip155:143/erc20:${IMMERSVE_MONEY_ACCOUNT_TOKEN_ADDRESS}`;
  const usMigrationFlags = {
    cardUsMigration: {
      enabled: true,
      minimumVersion: '0.0.0',
      startDate: '2020-01-01T00:00:00.000Z',
      endDate: '2099-01-01T00:00:00.000Z',
    },
    cardImmersve: { enabled: true, minimumVersion: '0.0.0' },
    cardImmersveConfig: {
      network: 'base-mainnet',
      fundingChannelId: 'usdc-base-channel',
      spenderAddress: '0x1111111111111111111111111111111111111111',
      fundingChannels: {
        moneyAccount: {
          source: 'moneyAccount',
          fundingChannelId: 'money-channel',
          assetId: moneyAssetId,
          spenderAddress: '0xBcD8FAeD3A67d72Ac7697D227582A6198B968964',
        },
      },
    },
    cardImmersveChains: DEFAULT_IMMERSVE_CHAINS,
    cardImmersveCountries: {
      US: { fundingChannel: 'moneyAccount' },
    },
  };

  const startedLink = {
    providerId: 'immersve',
    status: 'started',
    address: SELECTED_ADDRESS,
    updatedAt: 1,
  };

  it('prefers an Immersve onboarding link over a newer active Baanx link', async () => {
    const { controller, cardService } = setup({
      remoteFeatureFlags: usMigrationFlags,
    });
    cardService.getCardLinks.mockResolvedValue([
      link({
        provider: 'baanx',
        status: 'active',
        updatedAt: '2026-12-02T00:00:00.000Z',
      }),
      link({
        provider: 'immersve',
        status: 'onboarding',
        linkedAccountRef: refFor(SELECTED_ADDRESS),
        updatedAt: '2026-11-01T00:00:00.000Z',
      }),
    ]);

    await expect(
      controller.resolveSignIn({
        country: 'US',
        candidateAddresses: [SELECTED_ADDRESS],
        deviceAddresses: [SELECTED_ADDRESS],
      }),
    ).resolves.toMatchObject({
      kind: 'wallet',
      option: { providerId: 'immersve', method: 'siwe' },
      address: SELECTED_ADDRESS,
    });
  });

  it('opens the migration sheet for a Baanx-only US cardholder', async () => {
    const { controller, cardService } = setup({
      remoteFeatureFlags: usMigrationFlags,
    });
    cardService.getCardLinks.mockResolvedValue([
      link({ provider: 'baanx', status: 'active' }),
    ]);

    await expect(
      controller.resolveSignIn({
        country: 'US',
        candidateAddresses: [SELECTED_ADDRESS],
        deviceAddresses: [SELECTED_ADDRESS],
      }),
    ).resolves.toMatchObject({
      kind: 'migration',
      market: 'us',
      option: { providerId: 'baanx', method: 'email_password' },
    });
  });

  it('leaves sign-in unchanged when the link read fails', async () => {
    const { controller, cardService } = setup({
      remoteFeatureFlags: usMigrationFlags,
    });
    cardService.getCardLinks.mockRejectedValue(apiError(500));

    await expect(
      controller.resolveSignIn({
        country: 'US',
        candidateAddresses: [SELECTED_ADDRESS],
        deviceAddresses: [SELECTED_ADDRESS],
      }),
    ).resolves.toMatchObject({ kind: 'unresolved' });
  });

  const verifiedImmersveLink = () =>
    link({
      provider: 'immersve',
      status: 'active',
      linkedAccountRef: refFor(SELECTED_ADDRESS),
    });

  it('closes Baanx once after a confirmed US card', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const createCard = jest.fn();
    const getResumeCardInfo = jest
      .fn()
      .mockResolvedValue({ cardProgramId: 'program', fundingSourceIds: [] });
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        createCard,
        getResumeCardInfo,
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    controller.beginMigration('US');
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);
    await controller.completeMigrationAfterCardConfirmed();

    expect(requestAccountClosure).toHaveBeenCalledTimes(1);
    expect(createCard).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('completed');
  });

  it('asks Baanx to close again when a new US migration starts', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: {
          ...startedLink,
          market: 'US',
        } as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await controller.completeMigrationAfterCardConfirmed();
    controller.beginMigration('US');
    (
      controller as unknown as {
        update: (recipe: (state: CardControllerState) => void) => void;
      }
    ).update((state) => {
      state.signInLink = {
        ...startedLink,
        market: 'US',
      };
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);
    expect(requestAccountClosure).toHaveBeenCalledTimes(2);
  });

  it('finishes a US migration without closure when the Baanx session is missing', async () => {
    const requestAccountClosure = jest.fn();
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: {
          ...startedLink,
          market: 'US',
        } as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockImplementation(async (providerId) =>
      providerId === 'baanx'
        ? null
        : {
            accessToken: 'at',
            accessTokenExpiresAt: Date.now() + 60_000,
            location: 'international',
          },
    );

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);
    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('completed');
  });

  it('does not close Baanx when spending is ready but no card exists', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue(null),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    controller.beginMigration('US');
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(false);

    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('started');
  });

  it('retries a failed US link write without closing twice', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      link({
        provider: 'immersve',
        status: 'onboarding',
        linkedAccountRef: refFor(SELECTED_ADDRESS),
      }),
    ]);
    controller.beginMigration('US');
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(false);
    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('started');

    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);
    await controller.completeMigrationAfterCardConfirmed();

    expect(requestAccountClosure).toHaveBeenCalledTimes(1);
    expect(controller.getSignInLink()?.status).toBe('completed');
  });

  it('does not close Baanx for a US sign-up that is not a migration', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(false);

    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('started');
  });

  it('does not close Baanx for a UK started record when the selected country is US', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(false);

    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('started');
  });

  it('finishes a US migration without closure when no Baanx link is open', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: {
          ...startedLink,
          market: 'US',
        } as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'closed' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);

    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('completed');
  });

  it('requests Exodus closure when the closed Baanx link was migrated to Immersve', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: {
          ...startedLink,
          market: 'US',
        } as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({
        provider: 'baanx',
        status: 'closed',
        closedReason: 'migrated',
        migratedToProvider: 'immersve',
      }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);

    expect(requestAccountClosure).toHaveBeenCalledTimes(1);
    expect(controller.getSignInLink()?.status).toBe('completed');
  });

  it('completes a US migration when Exodus closure fails after a session refresh', async () => {
    const staleTokens = {
      accessToken: 'expired-at',
      refreshToken: 'rt',
      accessTokenExpiresAt: Date.now() - 60_000,
      refreshTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    };
    const freshTokens = {
      accessToken: 'fresh-at',
      refreshToken: 'fresh-rt',
      accessTokenExpiresAt: Date.now() + 60_000,
      refreshTokenExpiresAt: Date.now() + 86_400_000,
      location: 'international',
    };
    const requestAccountClosure = jest
      .fn()
      .mockRejectedValue(new Error('closure failed'));
    const refreshTokens = jest.fn().mockResolvedValue(freshTokens);
    const logout = jest.fn().mockResolvedValue(undefined);
    const { controller, cardService } = setup({
      provider: {
        requestAccountClosure,
        refreshTokens,
        validateTokens: jest.fn((tokens: { accessToken?: string }) =>
          tokens.accessToken === 'expired-at' ? 'needs_refresh' : 'valid',
        ),
        logout,
        getResumeCardInfo: jest.fn().mockResolvedValue({
          cardProgramId: 'program',
          fundingSourceIds: [],
        }),
      },
      state: {
        selectedCountry: 'US',
        activeProviderId: 'immersve',
        signInLink: {
          ...startedLink,
          market: 'US',
        } as unknown as CardControllerState['signInLink'],
      },
    });
    cardService.getCardLinks.mockResolvedValue([
      verifiedImmersveLink(),
      link({ provider: 'baanx', status: 'active' }),
    ]);
    jest.spyOn(CardTokenStore, 'get').mockImplementation(async (providerId) =>
      providerId === 'baanx'
        ? staleTokens
        : {
            accessToken: 'immersve-at',
            accessTokenExpiresAt: Date.now() + 60_000,
            location: 'international',
          },
    );

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(true);

    expect(refreshTokens).toHaveBeenCalledWith(staleTokens);
    expect(requestAccountClosure).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'fresh-at',
        refreshToken: 'fresh-rt',
      }),
    );
    expect(refreshTokens.mock.invocationCallOrder[0]).toBeLessThan(
      requestAccountClosure.mock.invocationCallOrder[0],
    );
    expect(controller.getSignInLink()?.status).toBe('completed');
    expect(logout).toHaveBeenCalled();

    await controller.completeMigrationAfterCardConfirmed();
    expect(requestAccountClosure).toHaveBeenCalledTimes(1);
  });

  it('does not ask Baanx to close a UK migration', async () => {
    const requestAccountClosure = jest.fn().mockResolvedValue(undefined);
    const { controller } = setup({
      provider: {
        requestAccountClosure,
        validateTokens: jest.fn().mockReturnValue('valid'),
        logout: jest.fn().mockResolvedValue(undefined),
      },
      state: {
        selectedCountry: 'GB',
        activeProviderId: 'immersve',
        signInLink: startedLink as unknown as CardControllerState['signInLink'],
      },
    });
    controller.beginMigration('GB');
    jest.spyOn(CardTokenStore, 'get').mockResolvedValue({
      accessToken: 'at',
      accessTokenExpiresAt: Date.now() + 60_000,
      location: 'international',
    });

    await expect(
      controller.completeMigrationAfterCardConfirmed(),
    ).resolves.toBe(false);

    expect(requestAccountClosure).not.toHaveBeenCalled();
    expect(controller.getSignInLink()?.status).toBe('started');
  });
});
