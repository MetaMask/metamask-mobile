import { ethers } from 'ethers';
import { CardTokenStore } from '../../../../app/core/Engine/controllers/card-controller/CardTokenStore';
import { CardController } from '../../../../app/core/Engine/controllers/card-controller/CardController';
import { ImmersveProvider } from '../../../../app/core/Engine/controllers/card-controller/providers/ImmersveProvider';
import { BaanxProvider } from '../../../../app/core/Engine/controllers/card-controller/providers/BaanxProvider';
import { CardProviderIds } from '../../../../app/core/Engine/controllers/card-controller/provider-types';
import type { CardControllerMessenger } from '../../../../app/core/Engine/controllers/card-controller/types';
import type { CardService } from '../../../../app/core/Engine/controllers/card-controller/services/CardService';
import type { ImmersveFundingChannel } from '../../../../app/selectors/featureFlagController/card/types';
import type { ImmersveService } from '../../../../app/core/Engine/controllers/card-controller/services/ImmersveService';
import type { BaanxService } from '../../../../app/core/Engine/controllers/card-controller/services/BaanxService';
import type { DelegationSettingsResponse } from '../../../../app/components/UI/Card/types';

type MockModule = Record<string, unknown>;

/** Live remote flags the card link reads while a harness scenario runs. */
const mockHarnessRemoteFlags: Record<string, unknown> = {};

const vaultFlag = (
  boringVault: string,
): {
  chainId: string;
  boringVault: string;
  tellerAddress: string;
  accountantAddress: string;
  lensAddress: string;
} => ({
  chainId: '0x8f',
  boringVault,
  tellerAddress: '0x0000000000000000000000000000000000000001',
  accountantAddress: '0x0000000000000000000000000000000000000002',
  lensAddress: '0x0000000000000000000000000000000000000003',
});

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
      store: {
        getState: (): object => ({
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: { ...mockHarnessRemoteFlags },
              },
            },
          },
        }),
        dispatch: jest.fn(),
      },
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
  sources: initialSources = [],
  prerequisites = [],
  pendingTransactions = [],
  receipt = null,
}: {
  channels: {
    standard: ImmersveFundingChannel;
    premium: ImmersveFundingChannel;
  };
  moneyAccountAddress: string;
  sources?: StoredSource[];
  prerequisites?: unknown[];
  pendingTransactions?: Record<string, unknown>[];
  receipt?: unknown;
}): CardMoneyLinkHandle => {
  for (const key of Object.keys(mockHarnessRemoteFlags)) {
    delete mockHarnessRemoteFlags[key];
  }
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
          transactions: [
            ...pendingTransactions,
            ...batches.map((_, index) => ({
              id: `tx-${index + 1}`,
              batchId: `batch-${index + 1}`,
            })),
          ],
        };
      }
      if (action === 'NetworkController:findNetworkClientIdByChainId') {
        return 'monad-mainnet';
      }
      if (action === 'NetworkController:getNetworkClientById') {
        return {
          provider: {
            request: async (): Promise<unknown> => receipt,
          },
        };
      }
      if (action === 'KeyringController:signPersonalMessage') {
        return Promise.resolve(`0x${'ab'.repeat(65)}`);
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

const approvalLog = (
  token: string,
  owner: string,
  spender: string,
  amount: string,
): { address: string; topics: string[]; data: string } => {
  const iface = new ethers.utils.Interface([
    'event Approval(address indexed owner, address indexed spender, uint256 value)',
  ]);
  const encoded = iface.encodeEventLog('Approval', [owner, spender, amount]);
  return {
    address: token,
    topics: [...encoded.topics],
    data: encoded.data,
  };
};

/**
 * Real CardController and BaanxProvider. HTTP, the transaction messenger, and
 * the receipt are mocked. A shared-hash run here does not show that Exodus
 * accepts the same hash for both currencies.
 */
export const buildBaanxSharedHashHarness = ({
  moneyAccountAddress,
  standardToken,
  premiumToken,
  delegationContract,
}: {
  moneyAccountAddress: string;
  standardToken: string;
  premiumToken: string;
  delegationContract: string;
}): CardMoneyLinkHandle => {
  mockHarnessRemoteFlags.moneyAccountVaultConfig = vaultFlag(standardToken);
  mockHarnessRemoteFlags.moneyAccountPremiumVaultConfig =
    vaultFlag(premiumToken);
  const settings = {
    networks: [
      {
        network: 'monad',
        environment: 'production',
        chainId: '143',
        delegationContract,
        tokens: {
          veda: { symbol: 'veda', address: standardToken, decimals: 6 },
          pvmusd: { symbol: 'pvmusd', address: premiumToken, decimals: 6 },
        },
      },
    ],
    count: 1,
    _links: { self: '/v1/delegation/chain/config' },
  } satisfies DelegationSettingsResponse;
  const amount = '1000000';
  const receipt = {
    status: '0x1',
    logs: [
      approvalLog(
        standardToken,
        moneyAccountAddress,
        delegationContract,
        amount,
      ),
      approvalLog(
        premiumToken,
        moneyAccountAddress,
        delegationContract,
        amount,
      ),
    ],
  };
  const posts: unknown[][] = [];
  const batches: unknown[] = [];
  const confirmed: ((meta: { id: string; hash: string }) => void)[] = [];
  let batchCount = 0;
  const service = {
    apiKey: 'k',
    setLocation: jest.fn(),
    get: jest.fn(async (path: string) => {
      if (path.startsWith('/v1/delegation/token')) {
        return {
          token: 'delegation-token',
          nonce: 'nonce-1',
          expiresAt: '2099-01-01T00:00:00.000Z',
        };
      }
      if (path === '/v1/wallet/external/priority') {
        return [
          {
            id: 2,
            address: moneyAccountAddress,
            currency: 'veda',
            network: 'monad',
            priority: 2,
          },
          {
            id: 4,
            address: moneyAccountAddress,
            currency: 'pvmusd',
            network: 'monad',
            priority: 1,
          },
        ];
      }
      return [];
    }),
    post: jest.fn(async (path: string, body: unknown) => {
      posts.push([path, body]);
      return {};
    }),
    put: jest.fn(async (path: string, body: unknown) => {
      posts.push([path, body]);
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
      if (action === 'NetworkController:getNetworkClientById') {
        return {
          provider: {
            request: async (): Promise<unknown> => receipt,
          },
        };
      }
      if (action === 'KeyringController:signPersonalMessage') {
        return Promise.resolve(`0x${'ab'.repeat(65)}`);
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

  const provider = new BaanxProvider({
    service: service as unknown as BaanxService,
  });
  const controller = new CardController({
    messenger,
    providers: { [CardProviderIds.Baanx]: provider },
    cardService: {} as CardService,
    sha256: async (): Promise<Uint8Array> => new Uint8Array(32),
    isBasicFunctionalityEnabled: (): boolean => true,
    state: {
      activeProviderId: CardProviderIds.Baanx,
      isAuthenticated: true,
      cardHomeData: { delegationSettings: settings },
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
