import type { CaipAssetType } from '@metamask/utils';
import { backgroundState } from '../util/test/initial-root-state';
import type { RootState } from '../reducers';
import fixture from './assets/__fixtures__/assets-controller-state-log.json';
import { usdcSolanaAsset } from '../components/UI/PayWith/constants';
import { formatFiat } from '../components/Views/confirmations/utils/fiat';
import { getFormatters } from '../components/hooks/useFormatters';
import { selectWalletPayToken, selectWalletPayTokens } from './payTokens';

// Built on a real logged AssetsController state, like the confirmations asset selector tests.
interface FixtureAssets {
  assetsBalance: Record<string, Record<string, { amount: string }>>;
  assetsInfo: Record<string, Record<string, unknown>>;
  assetsPrice: Record<string, Record<string, unknown>>;
  assetPreferences: Record<string, { hidden?: boolean }>;
  selectedCurrency: string;
}

const fixtureAssets = (
  fixture as unknown as { AssetsController: FixtureAssets }
).AssetsController;

const accountIds = Object.values(
  (
    fixture as unknown as {
      AccountTreeController: {
        accountTree: {
          wallets: Record<
            string,
            { groups: Record<string, { accounts: string[] }> }
          >;
        };
      };
    }
  ).AccountTreeController.accountTree.wallets,
).flatMap((wallet) =>
  Object.values(wallet.groups).flatMap((group) => group.accounts),
);

const evmAccountId = '3e1d713d-ef7a-42e7-9ac6-43e1a65b68aa';
const solanaAccountId = '59355c77-32f8-4eb3-af83-e1e308f4d138';

const baseEth = 'eip155:8453/slip44:60' as CaipAssetType;
const baseUsdc =
  'eip155:8453/erc20:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as CaipAssetType;
const mainnetUsdc =
  'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as CaipAssetType;
const solanaSol =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501' as CaipAssetType;
const sepoliaEth = 'eip155:11155111/slip44:60' as CaipAssetType;
const nft =
  'eip155:1/erc721:0xbc4ca0eda7647a8ab7c2061c2e118a18a936f13d' as CaipAssetType;
const usdcSolana = usdcSolanaAsset.id as CaipAssetType;

interface Seed {
  accountId?: string;
  assetId: string;
  amount: string;
  info?: Record<string, unknown>;
  price?: Record<string, unknown>;
  hidden?: boolean;
}

interface StateOptions {
  currency?: string;
  showFiatOnTestnets?: boolean;
  seeds?: Seed[];
}

function buildState({
  currency = fixtureAssets.selectedCurrency,
  showFiatOnTestnets = true,
  seeds = [],
}: StateOptions = {}) {
  const assets = structuredClone(fixtureAssets);
  assets.selectedCurrency = currency;

  for (const seed of seeds) {
    const accountId = seed.accountId ?? evmAccountId;
    assets.assetsBalance[accountId] = {
      ...assets.assetsBalance[accountId],
      [seed.assetId]: { amount: seed.amount },
    };
    if (seed.info) {
      assets.assetsInfo[seed.assetId] = seed.info;
    }
    if (seed.price) {
      assets.assetsPrice[seed.assetId] = seed.price;
    }
    if (seed.hidden) {
      assets.assetPreferences[seed.assetId] = { hidden: true };
    }
  }

  const accounts = Object.fromEntries(
    accountIds.map((id) => [
      id,
      {
        id,
        address: '0x1234567890123456789012345678901234567890',
        type: id === solanaAccountId ? 'solana:data-account' : 'eip155:eoa',
        scopes:
          id === solanaAccountId
            ? ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp']
            : ['eip155:0'],
        options: {},
        methods: [],
        metadata: {
          name: 'Account',
          importTime: 0,
          keyring: { type: 'HD Key Tree' },
        },
      },
    ]),
  );

  return {
    engine: {
      backgroundState: {
        ...backgroundState,
        ...fixture,
        AssetsController: assets,
        AccountsController: {
          internalAccounts: { accounts, selectedAccount: accountIds[0] },
        },
      },
    },
    settings: { basicFunctionalityEnabled: true, showFiatOnTestnets },
  } as unknown as RootState;
}

const fungible = (price: number, usdPrice: number) => ({
  assetPriceType: 'fungible',
  price,
  usdPrice,
  lastUpdated: 1,
});

describe('selectWalletPayToken', () => {
  it('returns the balance and fiat value in the selected currency', () => {
    const token = selectWalletPayToken(buildState(), baseEth);

    expect(token).toMatchObject({
      id: baseEth,
      balance: { amount: '0.008916679719112134' },
      metadata: expect.objectContaining({ symbol: 'ETH' }),
    });
    expect(token?.fiatValue).toBeCloseTo(
      0.008916679719112134 * 1950.5925293589,
    );
    expect(token?.balanceInSelectedCurrency).toBe(
      formatFiat(token?.fiatValue, 'chf'),
    );
  });

  it('values a stablecoin at 1 USD when the currency is USD', () => {
    const state = buildState({
      currency: 'usd',
      seeds: [
        {
          assetId: mainnetUsdc,
          amount: '10',
          price: fungible(1, 1.0015538132413382),
        },
      ],
    });

    expect(selectWalletPayToken(state, mainnetUsdc)?.fiatValue).toBe(10);
  });

  it('uses the USD price for a non-stablecoin when the currency is USD', () => {
    const state = buildState({ currency: 'usd' });
    const price = fixtureAssets.assetsPrice[baseEth];

    expect(selectWalletPayToken(state, baseEth)?.fiatValue).toBeCloseTo(
      0.008916679719112134 * (price.usdPrice as number),
    );
  });

  it('leaves the fiat value unknown for an unpriced token with a balance', () => {
    const token = selectWalletPayToken(
      buildState(),
      'eip155:8453/erc20:0xfAf87e196A29969094bE35DfB0Ab9d0b8518dB84' as CaipAssetType,
    );

    expect(token?.balance.amount).toBe('0.001');
    expect(token?.fiatValue).toBe(0);
    expect(token?.balanceInSelectedCurrency).toBeUndefined();
    expect(token?.price).toMatchObject({ price: 0 });
  });

  it('hides the fiat value of a testnet token unless fiat on testnets is on', () => {
    const seed = {
      assetId: sepoliaEth,
      amount: '2',
      info: { type: 'native', symbol: 'ETH', name: 'Ether', decimals: 18 },
      price: fungible(2000, 2000),
    };

    const hidden = selectWalletPayToken(
      buildState({ showFiatOnTestnets: false, seeds: [seed] }),
      sepoliaEth,
    );
    const shown = selectWalletPayToken(
      buildState({ showFiatOnTestnets: true, seeds: [seed] }),
      sepoliaEth,
    );

    expect(hidden?.balanceInSelectedCurrency).toBeUndefined();
    expect(shown?.fiatValue).toBe(4000);
  });

  it('returns a zero USDC on Solana placeholder when the wallet holds none', () => {
    expect(selectWalletPayToken(buildState(), usdcSolana)).toEqual({
      ...usdcSolanaAsset,
      balanceInSelectedCurrency: getFormatters().formatCurrency(0, 'chf'),
    });
  });

  it('returns the held USDC on Solana balance', () => {
    const state = buildState({
      seeds: [
        {
          accountId: solanaAccountId,
          assetId: usdcSolana,
          amount: '26.5',
          info: usdcSolanaAsset.metadata,
          price: fungible(0.81, 1),
        },
      ],
    });

    expect(selectWalletPayToken(state, usdcSolana)?.balance.amount).toBe(
      '26.5',
    );
  });

  it('returns nothing for a token the wallet does not hold', () => {
    expect(
      selectWalletPayToken(
        buildState(),
        'eip155:1/erc20:0x1111111111111111111111111111111111111111' as CaipAssetType,
      ),
    ).toBeUndefined();
  });

  it('returns nothing for a hidden token', () => {
    const state = buildState({
      seeds: [{ assetId: baseUsdc, amount: '49.9', hidden: true }],
    });

    expect(selectWalletPayToken(state, baseUsdc)).toBeUndefined();
  });

  it('returns nothing for an NFT', () => {
    expect(selectWalletPayToken(buildState(), nft)).toBeUndefined();
  });
});

describe('selectWalletPayTokens', () => {
  it('lists held tokens by fiat value, highest first, with zero USDC on Solana last', () => {
    const tokens = selectWalletPayTokens(buildState());

    expect(tokens.map((token) => token.id)).toEqual([
      'eip155:8453/erc20:0x55F9C8992fc4AbCE5ACa585bf8F18284a2379D4C',
      baseUsdc,
      baseEth,
      'eip155:56/erc20:0x5CA42204cDaa70d5c773946e69dE942b85CA6706',
      'eip155:8453/erc20:0xfAf87e196A29969094bE35DfB0Ab9d0b8518dB84',
      usdcSolana,
    ]);
  });

  it('lists USDC on Solana once when the wallet holds it', () => {
    const state = buildState({
      seeds: [
        {
          accountId: solanaAccountId,
          assetId: usdcSolana,
          amount: '100',
          info: usdcSolanaAsset.metadata,
          price: fungible(0.81, 1),
        },
      ],
    });

    const ids = selectWalletPayTokens(state).map((token) => token.id);

    expect(ids.filter((id) => id === usdcSolana)).toHaveLength(1);
    expect(
      selectWalletPayTokens(state).find((token) => token.id === usdcSolana)
        ?.balance.amount,
    ).toBe('100');
  });

  it('leaves out hidden tokens', () => {
    const state = buildState({
      seeds: [{ assetId: baseUsdc, amount: '49.9', hidden: true }],
    });

    expect(selectWalletPayTokens(state).map((token) => token.id)).not.toContain(
      baseUsdc,
    );
  });
});
