import { CardTokenStore } from './CardTokenStore';
import type { CardControllerMessenger } from './types';
import type { ImmersveFundingChannel } from '../../../../selectors/featureFlagController/card/types';
import { buildCardMoneyLinkHarness } from '../../../../../tests/integration/harnesses/card/card-money-link';

jest.mock('./CardTokenStore', () => ({
  CardTokenStore: {
    get: jest.fn(),
    set: jest.fn(),
    clear: jest.fn(),
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  annotateTrace: jest.fn(),
}));

jest.mock('../../../redux', () => ({
  __esModule: true,
  default: { store: { getState: () => ({}), dispatch: jest.fn() } },
}));

jest.mock('../../../redux/slices/card', () => ({
  resetCardState: jest.fn(() => ({ type: 'card/reset' })),
}));

jest.mock(
  '../../../../selectors/featureFlagController/gasFeesSponsored',
  () => ({
    getGasFeesSponsoredNetworkEnabled: () => () => true,
  }),
);

jest.mock('ethers', () => {
  const actual = jest.requireActual('ethers');
  return {
    ...actual,
    ethers: {
      ...actual.ethers,
      Contract: jest.fn().mockImplementation(() => ({
        allowance: jest.fn().mockResolvedValue({ toString: () => '0' }),
      })),
      providers: {
        ...actual.ethers.providers,
        StaticJsonRpcProvider: jest.fn().mockImplementation(() => ({
          getBlockNumber: jest.fn().mockResolvedValue(1),
        })),
      },
    },
  };
});

const STANDARD = '0x1111111111111111111111111111111111111111';
const PREMIUM = '0x2222222222222222222222222222222222222222';
const SPENDER = '0x3333333333333333333333333333333333333333';
const MONEY = '0x000000000000000000000000000000000000dEaD';

const makeJwt = (expMs: number): string => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(expMs / 1000) }),
  ).toString('base64');
  return `h.${payload}.s`;
};

const channel = (
  tokenAddress: string,
  fundingChannelId: string,
): ImmersveFundingChannel => ({
  source: 'moneyAccount',
  fundingChannelId,
  assetId: `eip155:143/erc20:${tokenAddress}`,
  spenderAddress: SPENDER,
  caipChainId: 'eip155:143',
  network: 'monad-mainnet',
  tokenAddress,
  decimals: 6,
  rpcUrl: 'https://rpc.example',
  cardProgramId: 'program-1',
});

describe('Card Money Account dual link', () => {
  it('confirms both vault approvals and creates one funded source', async () => {
    const posts: unknown[][] = [];
    const batches: unknown[] = [];
    const confirmed: ((meta: { id: string; hash: string }) => void)[] = [];
    const service = {
      get: jest.fn().mockResolvedValue({ items: [] }),
      post: jest.fn(async (path: string, body: unknown) => {
        posts.push([path, body]);
        if (path === '/api/funding-sources') {
          return { id: 'fs-premium', network: 'monad-mainnet' };
        }
        if (path === '/api/spending-prerequisites') {
          return { prerequisites: [] };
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
      call: jest.fn(async (action: string, ...args: unknown[]) => {
        if (action === 'TransactionController:addTransactionBatch') {
          batches.push(args[0]);
          return Promise.resolve({ batchId: 'batch-1' });
        }
        if (action === 'TransactionController:getState') {
          return {
            transactions: [{ id: 'tx-1', batchId: 'batch-1', hash: '0xhash' }],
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

    const { controller } = buildCardMoneyLinkHarness({
      messenger,
      service,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
    });

    const link = controller.linkMoneyAccountCard({
      moneyAccountAddress: MONEY,
      delegationAmountHuman: '1',
      approveBothVaults: true,
      fundedVault: 'premium',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirmed.forEach((handler) => handler({ id: 'tx-1', hash: '0xfirst' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirmed.forEach((handler) => handler({ id: 'tx-1', hash: '0xsecond' }));
    await link;

    expect(batches).toHaveLength(2);
    expect(batches[0]).toEqual(
      expect.objectContaining({
        requireApproval: false,
        isGasFeeSponsored: true,
      }),
    );
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual([
      [
        '/api/funding-sources',
        expect.objectContaining({ fundingChannelId: 'premium-channel' }),
      ],
    ]);
    expect(posts.some(([path]) => path === '/api/spending-prerequisites')).toBe(
      true,
    );
  });
});
