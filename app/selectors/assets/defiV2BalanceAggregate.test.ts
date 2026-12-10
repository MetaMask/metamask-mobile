import type {
  DeFiPositionsByAccount,
  DeFiProtocolPositionGroup,
  DeFiUnderlyingPosition,
} from '@metamask/assets-controllers';
import type {
  AssetsControllerState,
  EnabledNetworkMap,
} from '@metamask/assets-controller';
import type { CaipAssetType } from '@metamask/utils';
import { getDeFiV2BalanceAggregate } from './balances';

// Lowercase on the token side (AssetsController keys) and checksummed on the
// DeFi API side — the projection must still match them.
const USDC_LOWERCASE =
  'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;
const USDC_CHECKSUMMED =
  'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as CaipAssetType;
const WETH_LOWERCASE =
  'eip155:1/erc20:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' as CaipAssetType;

const ENABLED_MAINNET: EnabledNetworkMap = { eip155: { '0x1': true } };

const makePosition = (
  overrides: Partial<DeFiUnderlyingPosition> = {},
): DeFiUnderlyingPosition => ({
  assetId: USDC_CHECKSUMMED,
  chainId: 'eip155:1',
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
  balance: '100000000',
  marketValue: 100,
  positionType: 'deposit',
  poolAddress: '0xpool',
  groupId: 'group-1',
  ...overrides,
});

const makeGroup = (
  overrides: Partial<DeFiProtocolPositionGroup> = {},
): DeFiProtocolPositionGroup => ({
  protocolId: 'aave',
  productName: 'Aave V3',
  protocolIconUrl: '',
  chainId: 'eip155:1',
  marketValue: 0,
  iconGroup: [],
  sections: [{ productName: 'Aave V3', positions: [makePosition()] }],
  ...overrides,
});

const makePositions = (
  groups: DeFiProtocolPositionGroup[],
): DeFiPositionsByAccount => ({ 'account-1': groups });

const createState = (
  overrides: Partial<AssetsControllerState> = {},
): AssetsControllerState =>
  ({
    assetsInfo: {},
    assetsBalance: {},
    assetsPrice: {},
    customAssets: {},
    assetPreferences: {},
    selectedCurrency: 'usd',
    ...overrides,
  }) as AssetsControllerState;

const tokenState = (
  options: {
    amount?: string;
    price?: number;
    hidden?: boolean;
    assetId?: CaipAssetType;
  } = {},
): AssetsControllerState => {
  const assetId = options.assetId ?? USDC_LOWERCASE;
  return createState({
    assetsInfo: {
      [assetId]: {
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        type: 'erc20',
      },
    } as unknown as AssetsControllerState['assetsInfo'],
    assetsBalance: {
      'account-1': { [assetId]: { amount: options.amount ?? '100' } },
    } as unknown as AssetsControllerState['assetsBalance'],
    assetsPrice: (options.price === undefined
      ? {}
      : {
          [assetId]: { price: options.price },
        }) as unknown as AssetsControllerState['assetsPrice'],
    assetPreferences: (options.hidden
      ? { [assetId]: { hidden: true } }
      : {}) as unknown as AssetsControllerState['assetPreferences'],
  });
};

describe('getDeFiV2BalanceAggregate', () => {
  it('matches a checksummed DeFi holding to its token balance and deducts it once', () => {
    const positions = makePositions([
      makeGroup({
        marketValue: 70,
        sections: [
          {
            productName: 'Aave',
            positions: [makePosition({ marketValue: 60 })],
          },
          {
            productName: 'Aave',
            positions: [makePosition({ marketValue: 10 })],
          },
        ],
      }),
    ]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 70,
      hasPositions: true,
      // 100 USDC at $0.50, counted once despite two matching positions.
      overlappingTokensFiat: 50,
    });
  });

  it('does not deduct token balances held by other accounts', () => {
    const positions = makePositions([makeGroup({ marketValue: 60 })]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-2'],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
    });
  });

  it('sums the token contribution of every account in scope', () => {
    const positions: DeFiPositionsByAccount = {
      'account-1': [makeGroup({ marketValue: 10 })],
      'account-2': [makeGroup({ marketValue: 10 })],
    };
    const state = createState({
      assetsInfo: {
        [USDC_LOWERCASE]: {
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
          type: 'erc20',
        },
      } as unknown as AssetsControllerState['assetsInfo'],
      assetsBalance: {
        'account-1': { [USDC_LOWERCASE]: { amount: '100' } },
        'account-2': { [USDC_LOWERCASE]: { amount: '20' } },
      } as unknown as AssetsControllerState['assetsBalance'],
      assetsPrice: {
        [USDC_LOWERCASE]: { price: 0.5 },
      } as unknown as AssetsControllerState['assetsPrice'],
    });

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1', 'account-2'],
      assetsControllerState: state,
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 20,
      hasPositions: true,
      overlappingTokensFiat: 60,
    });
  });

  it('excludes positions on networks outside the enabled map', () => {
    const positions = makePositions([
      makeGroup({ chainId: 'eip155:137', marketValue: 60 }),
    ]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
    });
  });

  it('does not deduct liabilities from the overlapping token value', () => {
    const positions = makePositions([
      makeGroup({
        // Net of a 100 deposit and a 20 loan.
        marketValue: 80,
        sections: [
          {
            productName: 'Aave',
            positions: [makePosition({ marketValue: 100 })],
          },
          {
            productName: 'Aave',
            positions: [
              makePosition({
                assetId: WETH_LOWERCASE,
                symbol: 'WETH',
                marketValue: 20,
                positionType: 'loan',
              }),
            ],
          },
        ],
      }),
    ]);
    const state = createState({
      assetsInfo: {
        [USDC_LOWERCASE]: {
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
          type: 'erc20',
        },
        [WETH_LOWERCASE]: {
          symbol: 'WETH',
          name: 'Wrapped Ether',
          decimals: 18,
          type: 'erc20',
        },
      } as unknown as AssetsControllerState['assetsInfo'],
      assetsBalance: {
        'account-1': {
          [USDC_LOWERCASE]: { amount: '100' },
          [WETH_LOWERCASE]: { amount: '1' },
        },
      } as unknown as AssetsControllerState['assetsBalance'],
      assetsPrice: {
        [USDC_LOWERCASE]: { price: 0.5 },
        [WETH_LOWERCASE]: { price: 2000 },
      } as unknown as AssetsControllerState['assetsPrice'],
    });

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: state,
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 80,
      hasPositions: true,
      overlappingTokensFiat: 50,
    });
  });

  it('ignores holdings without a positive market value', () => {
    const positions = makePositions([
      makeGroup({
        marketValue: 0,
        sections: [
          {
            productName: 'Aave',
            positions: [
              makePosition({ marketValue: 0 }),
              makePosition({ marketValue: undefined }),
            ],
          },
        ],
      }),
    ]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 0,
      hasPositions: true,
      overlappingTokensFiat: 0,
    });
  });

  it('does not deduct hidden token balances', () => {
    const positions = makePositions([makeGroup({ marketValue: 60 })]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({
        amount: '100',
        price: 0.5,
        hidden: true,
      }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 60,
      hasPositions: true,
      overlappingTokensFiat: 0,
    });
  });

  it('does not deduct unpriced or empty token balances', () => {
    const positions = makePositions([makeGroup({ marketValue: 60 })]);

    const unpriced = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '100' }),
      enabledNetworkMap: ENABLED_MAINNET,
    });
    const empty = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '0', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(unpriced.overlappingTokensFiat).toBe(0);
    expect(empty.overlappingTokensFiat).toBe(0);
  });

  it('returns an empty aggregate without positions or accounts', () => {
    const noPositions = getDeFiV2BalanceAggregate({
      positionsByAccount: {},
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });
    const noAccounts = getDeFiV2BalanceAggregate({
      positionsByAccount: makePositions([makeGroup({ marketValue: 60 })]),
      accountIds: [],
      assetsControllerState: tokenState({ amount: '100', price: 0.5 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(noPositions).toEqual({
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
    });
    expect(noAccounts).toEqual({
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
    });
  });
});
