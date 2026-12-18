import { CardTokenStore } from '../../../../app/core/Engine/controllers/card-controller/CardTokenStore';
import { CardController } from '../../../../app/core/Engine/controllers/card-controller/CardController';
import { ImmersveProvider } from '../../../../app/core/Engine/controllers/card-controller/providers/ImmersveProvider';
import { CardProviderIds } from '../../../../app/core/Engine/controllers/card-controller/provider-types';
import type { CardControllerMessenger } from '../../../../app/core/Engine/controllers/card-controller/types';
import type { CardService } from '../../../../app/core/Engine/controllers/card-controller/services/CardService';
import type { ImmersveFundingChannel } from '../../../../app/selectors/featureFlagController/card/types';
import type { ImmersveService } from '../../../../app/core/Engine/controllers/card-controller/services/ImmersveService';

type MockModule = Record<string, unknown>;

jest.mock(
  '../../../../app/core/Engine/controllers/card-controller/CardTokenStore',
  (): MockModule => ({
    CardTokenStore: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
  }),
);

jest.mock(
  '../../../../app/util/Logger',
  (): MockModule => ({
    __esModule: true,
    default: { error: jest.fn(), log: jest.fn() },
  }),
);

jest.mock(
  '../../../../app/util/trace',
  (): MockModule => ({ trace: jest.fn(), annotateTrace: jest.fn() }),
);

jest.mock(
  '../../../../app/core/redux',
  (): MockModule => ({
    __esModule: true,
    default: {
      store: { getState: (): object => ({}), dispatch: jest.fn() },
    },
  }),
);

jest.mock(
  '../../../../app/core/redux/slices/card',
  (): MockModule => ({
    resetCardState: jest.fn((): { type: string } => ({ type: 'card/reset' })),
  }),
);

jest.mock(
  '../../../../app/selectors/featureFlagController/gasFeesSponsored',
  (): MockModule => ({
    getGasFeesSponsoredNetworkEnabled: (): (() => boolean) => () => true,
  }),
);

jest.mock('ethers', (): MockModule => {
  const actual = jest.requireActual('ethers');
  return {
    ...actual,
    ethers: {
      ...actual.ethers,
      Contract: jest.fn().mockImplementation((): { allowance: jest.Mock } => ({
        allowance: jest.fn().mockResolvedValue({ toString: (): string => '0' }),
      })),
      providers: {
        ...actual.ethers.providers,
        StaticJsonRpcProvider: jest
          .fn()
          .mockImplementation((): { getBlockNumber: jest.Mock } => ({
            getBlockNumber: jest.fn().mockResolvedValue(1),
          })),
      },
    },
  };
});

interface StoredSource {
  id: string;
  fundingChannelId: string;
  fundingAddress: string;
}

export interface CardMoneyLinkHandle {
  controller: CardController;
  batches: unknown[];
  posts: unknown[][];
  confirm: (id: string, hash: string) => void;
}

const makeJwt = (expMs: number): string => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(expMs / 1000) }),
  ).toString('base64');
  return `h.${payload}.s`;
};

export const buildCardMoneyLinkHarness = ({
  channels,
  moneyAccountAddress,
  initialSources = [],
  prerequisites = [],
}: {
  channels: {
    standard: ImmersveFundingChannel;
    premium: ImmersveFundingChannel;
  };
  moneyAccountAddress: string;
  initialSources?: StoredSource[];
  prerequisites?: unknown[];
}): CardMoneyLinkHandle => {
  const posts: unknown[][] = [];
  const batches: unknown[] = [];
  const confirmed: ((meta: { id: string; hash: string }) => void)[] = [];
  const sources: StoredSource[] = [...initialSources];
  let batchCount = 0;
  const service = {
    get: jest.fn(async () => ({ items: sources })),
    post: jest.fn(async (path: string, body: unknown) => {
      posts.push([path, body]);
      if (path === '/api/funding-sources') {
        const created = {
          id: 'fs-premium',
          fundingChannelId: 'premium-channel',
          fundingAddress: moneyAccountAddress,
        };
        sources.splice(0, sources.length, created);
        return { id: created.id, network: 'monad-mainnet' };
      }
      if (path === '/api/spending-prerequisites') {
        return { prerequisites };
      }
      return {};
    }),
  };
  const messenger = {
    subscribe: jest.fn(
      (
        event: string,
        handler: (meta: { id: string; hash: string }) => void,
      ) => {
        if (event === 'TransactionController:transactionConfirmed') {
          confirmed.push(handler);
        }
      },
    ),
    unsubscribe: jest.fn(),
    publish: jest.fn(),
    registerActionHandler: jest.fn(),
    unregisterActionHandler: jest.fn(),
    clearEventSubscriptions: jest.fn(),
    registerInitialEventPayload: jest.fn(),
    call: jest.fn((action: string, ...args: unknown[]): unknown => {
      if (action === 'TransactionController:addTransactionBatch') {
        batchCount += 1;
        batches.push(args[0]);
        return Promise.resolve({ batchId: `batch-${batchCount}` });
      }
      if (action === 'TransactionController:getState') {
        return {
          transactions: batches.map((_, index) => ({
            id: `tx-${index + 1}`,
            batchId: `batch-${index + 1}`,
          })),
        };
      }
      if (action === 'NetworkController:findNetworkClientIdByChainId') {
        return 'monad-mainnet';
      }
      if (action === 'RemoteFeatureFlagController:getState') {
        return { remoteFeatureFlags: {} };
      }
      return undefined;
    }),
  } as unknown as CardControllerMessenger;

  const exp = Date.now() + 60 * 60 * 1000;
  (CardTokenStore.get as jest.Mock).mockResolvedValue({
    accessToken: makeJwt(exp),
    refreshToken: makeJwt(exp),
    accessTokenExpiresAt: exp,
    refreshTokenExpiresAt: exp,
    location: 'international',
    cardholderAccountId: 'cardholder-1',
  });

  const provider = new ImmersveProvider({
    service: service as unknown as ImmersveService,
    config: {
      apiKey: 'test-key',
      baseUrl: 'https://example.test',
      secureBaseUrl: 'https://example.test',
      clientApplicationId: 'client',
      appUrl: 'https://example.test',
    },
    getFundingChannel: (): ImmersveFundingChannel => channels.standard,
    getMoneyAccountVaultChannels: (): {
      standard: ImmersveFundingChannel;
      premium: ImmersveFundingChannel;
    } => channels,
  });
  const controller = new CardController({
    messenger,
    providers: { [CardProviderIds.Immersve]: provider },
    cardService: {} as CardService,
    sha256: async (): Promise<Uint8Array> => new Uint8Array(32),
    isBasicFunctionalityEnabled: (): boolean => true,
    state: {
      activeProviderId: CardProviderIds.Immersve,
      isAuthenticated: true,
    },
  });

  return {
    controller,
    batches,
    posts,
    confirm: (id: string, hash: string) => {
      confirmed.forEach((handler) => handler({ id, hash }));
    },
  };
};
