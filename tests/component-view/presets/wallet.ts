import { createStateFixture } from '../stateFixture';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';

interface InitialStateWalletOptions {
  deterministicFiat?: boolean;
}

/**
 * Returns a pre-configured StateFixtureBuilder tailored for Wallet view.
 * It sets the minimal required background controllers and app slices
 * to make Wallet screens render without extra mocks.
 *
 * Use chainable calls on the returned builder to customize per-test needs.
 */
export const initialStateWallet = (options?: InitialStateWalletOptions) => {
  const builder = createStateFixture()
    .withMinimalAccounts()
    .withMinimalMainnetNetwork()
    .withMinimalMultichainNetwork(true)
    .withMinimalSmartTransactions()
    .withPreferences({
      useTokenDetection: false,
      tokenNetworkFilter: { '0x1': true },
    } as unknown as Record<string, unknown>)
    .withMinimalGasFee()
    .withMinimalTransactionController()
    .withMinimalKeyringController()
    .withMinimalTokenRates()
    .withMinimalMultichainAssetsRates()
    .withMinimalAnalyticsController()
    .withAccountTreeForSelectedAccount()
    .withRemoteFeatureFlags({})
    .withOverrides({
      engine: {
        backgroundState: {
          CurrencyRateController: {
            currentCurrency: 'USD',
            currencyRates: {},
          },
          AssetsController: {
            selectedCurrency: 'usd',
            // Settled so home balance/token skeletons clear in CV fixtures.
            assetsLoadingStatus: { 'acc-1': 'loaded' },
          },
          AccountTrackerController: {
            accountsByChainId: {
              '0x1': {
                '0x0000000000000000000000000000000000000001': {
                  address: '0x0000000000000000000000000000000000000001',
                  balance: '0x0',
                },
              },
            },
          },
          TokenBalancesController: {
            tokenBalances: {},
          },
          TokensController: {
            allTokens: {
              '0x1': {
                '0x0000000000000000000000000000000000000001': [],
              },
            },
            allDetectedTokens: {},
            allIgnoredTokens: {},
          },
          MultichainBalancesController: {
            balances: {},
          },
          MultichainAssetsController: {
            accountsAssets: {},
            assetsMetadata: {},
            allIgnoredAssets: {},
          },
          MultichainTransactionsController: {
            nonEvmTransactions: {},
          },
          MoneyAccountController: {
            moneyAccounts: {},
            defaultMoneyAccountId: null,
          },
          NftController: {
            allNfts: {},
            allNftContracts: {},
          },
        },
      },
      collectibles: {
        isNftFetchingProgress: false,
      },
    } as unknown as DeepPartial<RootState>);

  if (options?.deterministicFiat) {
    builder.withOverrides({
      engine: {
        backgroundState: {
          CurrencyRateController: {
            currentCurrency: 'USD',
            currencyRates: {
              ETH: { conversionRate: 2000 },
            },
            conversionRate: 2000,
          },
          AssetsController: {
            selectedCurrency: 'usd',
            assetsInfo: {
              'eip155:1/slip44:60': {
                type: 'native',
                symbol: 'ETH',
                name: 'Ethereum',
                decimals: 18,
              },
            },
            assetsPrice: {
              'eip155:1/slip44:60': {
                assetPriceType: 'fungible',
                id: 'eth',
                price: 2000,
                usdPrice: 2000,
                lastUpdated: 1700000000000,
              },
            },
          },
          TokenRatesController: {
            marketData: {
              '0x1': {
                '0x0000000000000000000000000000000000000000': {
                  tokenAddress: '0x0000000000000000000000000000000000000000',
                  currency: 'ETH',
                  price: 1,
                },
              },
            },
          },
          MultichainAssetsRatesController: {
            conversionRates: {},
          },
        },
      },
    } as unknown as DeepPartial<RootState>);
  }

  return builder;
};
