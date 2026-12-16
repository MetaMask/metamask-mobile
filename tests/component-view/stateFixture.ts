import type { DeepPartial } from '../../app/util/test/renderWithProvider';
import type { RootState } from '../../app/reducers';
import {
  formatAddressToAssetId,
  formatChainIdToCaip,
  getNativeAssetForChainId,
} from '@metamask/bridge-controller';
// Removed dependency on large JSON snapshot; tests compose state via builder helpers

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.prototype.toString.call(value) === '[object Object]'
  );
}

export function deepMerge<T extends PlainObject, U extends PlainObject>(
  target: T,
  source: U,
): T & U {
  const output: PlainObject = { ...target };
  Object.keys(source).forEach((key) => {
    const sourceValue = (source as PlainObject)[key];
    const targetValue = output[key];
    if (isPlainObject(sourceValue) && isPlainObject(targetValue)) {
      output[key] = deepMerge(targetValue, sourceValue);
    } else {
      output[key] = sourceValue;
    }
  });
  return output as T & U;
}

export const defaultFeatureFlags: Record<string, unknown> = {
  enableMultichainAccountsState2: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  enableMultichainAccounts: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  rewardsAnnouncementModalEnabled: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  rewardsEnableCardSpend: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  perpsPerpTradingEnabled: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  perpsPerpTradingServiceInterruptionBannerEnabled: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
  perpsPerpGtmOnboardingModalEnabled: {
    enabled: false,
    featureVersion: null,
    minimumVersion: null,
  },
};

export function createFeatureFlags(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return deepMerge(
    defaultFeatureFlags as PlainObject,
    overrides as PlainObject,
  );
}

function deriveSelectedAccountId(
  accountsCtl:
    | {
        internalAccounts?: {
          accounts?: Record<string, { id: string }>;
          selectedAccount?: string;
        };
      }
    | undefined,
): string {
  const availableAccounts = accountsCtl?.internalAccounts?.accounts ?? {};
  const selectedAccountId =
    accountsCtl?.internalAccounts?.selectedAccount ??
    Object.keys(availableAccounts)[0];
  return typeof selectedAccountId === 'string' ? selectedAccountId : '';
}

/** Account group id produced for the selected account by the fixture. */
export const TEST_ACCOUNT_GROUP_ID = 'entropy:wallet1/0';

export function buildNormalizedAccountTree(
  bg: Record<string, unknown>,
): Record<string, unknown> {
  const accountsCtl = (bg?.AccountsController ?? {}) as {
    internalAccounts?: {
      accounts?: Record<string, { id: string }>;
      selectedAccount?: string;
    };
  };
  const selectedAccountId = deriveSelectedAccountId(accountsCtl);
  const GROUP_ID = TEST_ACCOUNT_GROUP_ID;
  const WALLETS_KEY = 'entropy:wallet1';
  return {
    accountTree: {
      wallets: {
        [WALLETS_KEY]: {
          id: WALLETS_KEY,
          type: 'Entropy',
          metadata: { name: 'Wallet 1', entropy: { id: 'wallet1' } },
          groups: {
            [GROUP_ID]: {
              id: GROUP_ID,
              type: 'MultipleAccount',
              metadata: {
                name: 'Group 1',
                pinned: false,
                hidden: false,
                lastSelected: 0,
              },
              accounts: selectedAccountId ? [selectedAccountId] : [],
            },
          },
        },
      },
    },
    selectedAccountGroup: GROUP_ID,
  };
}

export interface StateFixtureBuilder {
  withRemoteFeatureFlags(
    overrides: Record<string, unknown>,
  ): StateFixtureBuilder;
  withPreferences(overrides: Record<string, unknown>): StateFixtureBuilder;
  withMinimalAccounts(selectedAddress?: string): StateFixtureBuilder;
  withMinimalMainnetNetwork(): StateFixtureBuilder;
  withMinimalTokensController(chainIds?: string[]): StateFixtureBuilder;
  withMinimalSmartTransactions(): StateFixtureBuilder;
  withMinimalGasFee(): StateFixtureBuilder;
  withMinimalEarnController(): StateFixtureBuilder;
  withMinimalTransactionController(): StateFixtureBuilder;
  withMinimalApprovalController(
    pendingApprovals?: Record<string, unknown>,
  ): StateFixtureBuilder;
  withMinimalKeyringController(): StateFixtureBuilder;
  withMinimalMultichainNetwork(isEvmSelected?: boolean): StateFixtureBuilder;
  withMinimalBridgeController(): StateFixtureBuilder;
  withMinimalTokenRates(): StateFixtureBuilder;
  withMinimalMultichainAssetsRates(): StateFixtureBuilder;
  withMinimalMultichainBalances(): StateFixtureBuilder;
  withMinimalMultichainAssets(): StateFixtureBuilder;
  withMinimalMultichainTransactions(): StateFixtureBuilder;
  withMinimalAnalyticsController(options?: {
    optedIn?: boolean;
    analyticsId?: string;
  }): StateFixtureBuilder;
  withBridgeRecommendedQuoteEvmSimple(params?: {
    srcAmount?: string;
    srcTokenAddress?: string;
    destTokenAddress?: string;
    chainIdHex?: string;
  }): StateFixtureBuilder;
  withAccountTreeForSelectedAccount(): StateFixtureBuilder;
  withOverrides(overrides: DeepPartial<RootState>): StateFixtureBuilder;
  build(): DeepPartial<RootState>;
}

/** Fixed import time for fixture account metadata, so fixture state is
 * deterministic across runs (importTime has no recency consumers; views
 * never compare it to the wall clock). */
export const FIXTURE_IMPORT_TIME_MS = 1_735_689_600_000;

export function createStateFixture(): StateFixtureBuilder {
  const baseState = {
    engine: { backgroundState: {} },
    settings: {
      basicFunctionalityEnabled: true,
    },
  } as unknown as DeepPartial<RootState>;
  let current: DeepPartial<RootState> = baseState;

  const api: StateFixtureBuilder = {
    withRemoteFeatureFlags(overrides) {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const mergedFlags = createFeatureFlags(overrides);
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              RemoteFeatureFlagController: {
                ...((bg as PlainObject)
                  ?.RemoteFeatureFlagController as PlainObject),
                remoteFeatureFlags: mergedFlags,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withBridgeRecommendedQuoteEvmSimple(params) {
      const {
        srcAmount = '1000000000000000000', // 1 ETH in wei
        srcTokenAddress = '0x0000000000000000000000000000000000000000',
        destTokenAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        chainIdHex = '0x1',
      } = params ?? {};
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const now = Date.now();
      const numericChainId = parseInt(chainIdHex, 16);
      const quoteResponse = {
        namespace: 'eip155',
        chainId: formatChainIdToCaip(numericChainId),
        quote: {
          aggregator: 'bridge-1',
          protocols: ['bridge-1'],
          steps: [],
          requestId: 'req-1',
          src: {
            asset: {
              address: srcTokenAddress,
              decimals: 18,
              symbol: 'ETH',
              assetId: formatAddressToAssetId(
                srcTokenAddress,
                numericChainId,
              ) as `${string}:${string}/${string}:${string}`,
              name: 'Ether',
            },
            amount: srcAmount,
          },
          dest: {
            asset: {
              address: destTokenAddress,
              decimals: 6,
              symbol: 'USDC',
              name: 'USD Coin',
              assetId: formatAddressToAssetId(
                destTokenAddress,
                numericChainId,
              ) as `${string}:${string}/${string}:${string}`,
            },
            amount: '1000000',
            minAmount: '100000',
          },
          feeData: {
            metabridge: [
              {
                amount: '0',
                asset: {
                  address: srcTokenAddress,
                  chainId: numericChainId,
                  decimals: 18,
                  symbol: 'ETH',
                  name: 'Ether',
                  assetId: formatAddressToAssetId(
                    srcTokenAddress,
                    numericChainId,
                  ) as `${string}:${string}/${string}:${string}`,
                },
              },
            ],
            network: [
              {
                amount: '1000000000000000',
                normalizedAmount: '0.001',
                valueInCurrency: '2',
                asset: getNativeAssetForChainId(numericChainId),
              },
            ],
          },
          gasIncluded: false,
          priceData: { priceImpact: { amount: '0.01' } },
        },
        estimatedProcessingTimeInSeconds: 30,
        trade: {
          chainId: numericChainId,
          to: '0x0000000000000000000000000000000000000000',
          from: '0x0000000000000000000000000000000000000000',
          data: '0x0',
          value: '0x0',
          gasLimit: 100,
        },
      };

      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              RemoteFeatureFlagController: {
                ...((bg as PlainObject)
                  ?.RemoteFeatureFlagController as PlainObject),
                remoteFeatureFlags: {
                  bridgeConfig: {
                    minimumVersion: '0.0.0',
                    maxRefreshCount: 5,
                    refreshRate: 30000,
                    support: true,
                    chains: {
                      // enable mainnet as src/dest
                      [`eip155:${parseInt(chainIdHex, 16)}`]: {
                        isActiveSrc: true,
                        isActiveDest: true,
                      },
                    },
                  },
                  bridgeConfigV2: {
                    minimumVersion: '0.0.0',
                    maxRefreshCount: 5,
                    refreshRate: 30000,
                    support: true,
                    chains: {
                      // enable mainnet as src/dest
                      [`eip155:${parseInt(chainIdHex, 16)}`]: {
                        isActiveSrc: true,
                        isActiveDest: true,
                        isGaslessSwapEnabled: false,
                      },
                    },
                  },
                },
              },
              CurrencyRateController: {
                currentCurrency: 'USD',
                currencyRates: {
                  ETH: { conversionRate: 2000 },
                },
                conversionRate: 2000,
              },
              TokenRatesController: {
                marketData: {},
              },
              MultichainAssetsRatesController: {
                conversionRates: {},
              },
              BridgeController: {
                quoteRequest: [
                  {
                    srcChainId: numericChainId,
                    srcTokenAddress,
                    destChainId: numericChainId,
                    destTokenAddress,
                    destAddress: '',
                    srcAmount,
                    slippage: 0.005,
                  },
                ],
                quotes: [quoteResponse],
                recommendedQuote: quoteResponse,
                quotesLastFetched: now,
                quotesLoadingStatus: 'SUCCEEDED',
                isInPolling: false,
                quotesRefreshCount: 0,
                quoteFetchError: null,
                tokenWarnings: [],
                inputPrimaryDenomination: 'token_amount',
                quoteStreamComplete: null,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMultichainAssetsRates() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              MultichainAssetsRatesController: {
                conversionRates: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMultichainBalances() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              MultichainBalancesController: {
                balances: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMultichainAssets() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              MultichainAssetsController: {
                accountsAssets: {},
                assetsMetadata: {},
                allIgnoredAssets: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMultichainTransactions() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              MultichainTransactionsController: {
                nonEvmTransactions: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalTokenRates() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              TokenRatesController: {
                marketData: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalBridgeController() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              BridgeController: {
                quoteRequest: [
                  {
                    srcChainId: undefined,
                    srcTokenAddress: undefined,
                    destChainId: undefined,
                    destTokenAddress: undefined,
                    destAddress: undefined,
                    srcAmount: undefined,
                    slippage: 0.005,
                  },
                ],
                isInPolling: false,
                quotesLastFetched: 0,
                quotes: [],
                tokenWarnings: [],
                inputPrimaryDenomination: 'token_amount',
                quoteStreamComplete: null,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMultichainNetwork(isEvmSelected = true) {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              MultichainNetworkController: {
                isEvmSelected,
                networksWithTransactionActivity: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalKeyringController() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              KeyringController: {
                keyrings: [],
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalTransactionController() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              TransactionController: {
                transactions: [],
                swapsTransactions: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalGasFee() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              GasFeeController: {
                gasFeeEstimatesByChainId: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalEarnController() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              EarnController: {
                pooled_staking: {
                  isEligible: false,
                },
                lending: {
                  markets: [],
                  positions: [],
                  isEligible: false,
                },
                tron_staking: null,
                lastUpdated: 0,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalSmartTransactions() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const existingRemoteFlags = (
        (bg as PlainObject)?.RemoteFeatureFlagController as PlainObject
      )?.remoteFeatureFlags as PlainObject;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              SmartTransactionsController: {
                smartTransactionsState: {},
              },
              RemoteFeatureFlagController: {
                ...((bg as PlainObject)
                  ?.RemoteFeatureFlagController as PlainObject),
                remoteFeatureFlags: {
                  ...existingRemoteFlags,
                  smartTransactionsNetworks: {
                    default: {
                      mobileActive: false,
                      mobileActiveIOS: false,
                      mobileActiveAndroid: false,
                    },
                    '0x1': {
                      mobileActive: false,
                      mobileActiveIOS: false,
                      mobileActiveAndroid: false,
                    },
                  },
                },
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalMainnetNetwork() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              NetworkController: {
                selectedNetworkClientId: 'mainnet',
                networksMetadata: {
                  mainnet: {
                    status: 'available',
                    EIPS: { 1559: true },
                  },
                },
                networkConfigurationsByChainId: {
                  '0x1': {
                    chainId: '0x1',
                    rpcEndpoints: [
                      {
                        networkClientId: 'mainnet',
                        url: 'https://mainnet.infura.io/v3/{infuraProjectId}',
                        type: 'infura',
                        name: 'Ethereum Network default RPC',
                      },
                    ],
                    defaultRpcEndpointIndex: 0,
                    blockExplorerUrls: ['https://etherscan.io'],
                    defaultBlockExplorerUrlIndex: 0,
                    name: 'Ethereum Main Network',
                    nativeCurrency: 'ETH',
                  },
                },
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    /**
     * Sets TokensController.allTokens so selectAccountTokensAcrossChainsForAddress
     * does not read undefined (e.g. BridgeTokenSelector, useTokensWithBalance).
     * Uses the same default address as withMinimalAccounts so chainId/address
     * keys match. Optional chainIds default to ['0x1']; add '0xe708' for Linea.
     */
    withMinimalTokensController(chainIds: string[] = ['0x1']) {
      const defaultAddress = '0x0000000000000000000000000000000000000001';
      const allTokens: Record<string, Record<string, unknown[]>> = {};
      for (const chainId of chainIds) {
        allTokens[chainId] = { [defaultAddress]: [] };
      }
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              TokensController: {
                allTokens,
                allIgnoredTokens: {},
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withPreferences(overrides) {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              PreferencesController: {
                ...((bg as PlainObject)?.PreferencesController as PlainObject),
                ...overrides,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalAccounts(
      selectedAddress = '0x0000000000000000000000000000000000000001',
    ) {
      const accountId = 'acc-1';
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              AccountsController: {
                internalAccounts: {
                  accounts: {
                    [accountId]: {
                      id: accountId,
                      address: selectedAddress,
                      metadata: {
                        name: 'Account 1',
                        importTime: FIXTURE_IMPORT_TIME_MS,
                        keyring: { type: 'HD Key Tree' },
                      },
                      options: {},
                      methods: [
                        'personal_sign',
                        'eth_sign',
                        'eth_signTransaction',
                        'eth_signTypedData_v1',
                        'eth_signTypedData_v3',
                        'eth_signTypedData_v4',
                      ],
                      type: 'eip155:eoa',
                      scopes: ['eip155:0'],
                    },
                  },
                  selectedAccount: accountId,
                },
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withAccountTreeForSelectedAccount() {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const normalizedAccountTree = buildNormalizedAccountTree(bg);
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              AccountTreeController: {
                ...((bg as PlainObject)?.AccountTreeController as PlainObject),
                ...normalizedAccountTree,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalAnalyticsController(options = {}) {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const { optedIn = false, analyticsId = 'test-analytics-id' } = options;
      current = deepMerge(
        current as PlainObject,
        {
          engine: {
            backgroundState: {
              ...bg,
              AnalyticsController: {
                optedIn,
                analyticsId,
              },
            },
          },
        } as unknown as DeepPartial<RootState> as PlainObject,
      );
      return api;
    },
    withMinimalApprovalController(pendingApprovals = {}) {
      const bg = (current.engine?.backgroundState ?? {}) as unknown as Record<
        string,
        unknown
      >;
      const approvalOverride: PlainObject = {
        engine: {
          backgroundState: {
            ...bg,
            ApprovalController: {
              pendingApprovals,
              pendingApprovalCount: Object.keys(pendingApprovals).length,
              approvalFlows: [],
            },
          },
        },
      };
      current = deepMerge(current as PlainObject, approvalOverride);
      return api;
    },
    withOverrides(overrides) {
      current = deepMerge(current as PlainObject, overrides as PlainObject);
      return api;
    },
    build() {
      return current;
    },
  };

  return api;
}
