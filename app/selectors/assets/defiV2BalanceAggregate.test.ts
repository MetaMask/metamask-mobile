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
): AssetsControllerState => ({
  assetsInfo: {},
  assetsBalance: {},
  assetsPrice: {},
  customAssets: {},
  assetPreferences: {},
  selectedCurrency: 'usd',
  ...overrides,
});

const tokenState = (
  options: {
    amount?: string;
    price?: number;
    percentChange?: number;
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
          [assetId]: {
            price: options.price,
            pricePercentChange1d: options.percentChange ?? 0,
          },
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
      overlappingTokensPreviousFiat: 50,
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
      overlappingTokensPreviousFiat: 0,
    });
  });

  it('sums the token contribution of every account in scope', () => {
    const withPositionValue = (marketValue: number) =>
      makeGroup({
        marketValue,
        sections: [
          {
            productName: 'Aave V3',
            positions: [makePosition({ marketValue })],
          },
        ],
      });
    const positions: DeFiPositionsByAccount = {
      'account-1': [withPositionValue(10)],
      'account-2': [withPositionValue(10)],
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
      overlappingTokensFiat: 20,
      overlappingTokensPreviousFiat: 20,
    });
  });

  it('deducts no more than the value of the matched DeFi position', () => {
    // $10,000 of liquid USDC backing a $10 supplied position: only the $10 the
    // position contributes is double-counted.
    const positions = makePositions([
      makeGroup({
        marketValue: 10,
        sections: [
          {
            productName: 'Aave V3',
            positions: [makePosition({ marketValue: 10 })],
          },
        ],
      }),
    ]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({ amount: '10000', price: 1 }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    expect(result).toEqual({
      valueFiat: 10,
      hasPositions: true,
      overlappingTokensFiat: 10,
      overlappingTokensPreviousFiat: 10,
    });
  });

  it('reports the deducted contribution one day ago on the same price baseline', () => {
    const positions = makePositions([makeGroup({ marketValue: 60 })]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({
        amount: '100',
        price: 0.5,
        percentChange: 25,
      }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    // $50 now, $40 one day ago at +25%.
    expect(result.overlappingTokensFiat).toBe(50);
    expect(result.overlappingTokensPreviousFiat).toBe(40);
  });

  it('scales the one-day baseline by the capped deduction', () => {
    const positions = makePositions([
      makeGroup({
        marketValue: 10,
        sections: [
          {
            productName: 'Aave V3',
            positions: [makePosition({ marketValue: 10 })],
          },
        ],
      }),
    ]);

    const result = getDeFiV2BalanceAggregate({
      positionsByAccount: positions,
      accountIds: ['account-1'],
      assetsControllerState: tokenState({
        amount: '100',
        price: 1,
        percentChange: 100,
      }),
      enabledNetworkMap: ENABLED_MAINNET,
    });

    // $100 now ($50 yesterday); the $10 position deducts $10 now and $5 then.
    expect(result.overlappingTokensFiat).toBe(10);
    expect(result.overlappingTokensPreviousFiat).toBe(5);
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
      overlappingTokensPreviousFiat: 0,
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
      overlappingTokensPreviousFiat: 50,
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
      overlappingTokensPreviousFiat: 0,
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
      overlappingTokensPreviousFiat: 0,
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
      overlappingTokensPreviousFiat: 0,
    });
    expect(noAccounts).toEqual({
      valueFiat: 0,
      hasPositions: false,
      overlappingTokensFiat: 0,
      overlappingTokensPreviousFiat: 0,
    });
  });
});
