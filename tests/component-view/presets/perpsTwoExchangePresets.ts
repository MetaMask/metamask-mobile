import type {
  AccountAggregateMetadata,
  AccountState,
  PerpsMarketData,
  PerpsProviderType,
  Position,
} from '@metamask/perps-controller';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import type { PerpsStreamOverrides } from '../renderers/perpsViewRenderer';
import {
  createBtcMarketForViews,
  createEthMarketForViews,
  createFundedAccountForViews,
  createLongPositionForViews,
} from '../fixtures/perpsViewFixtures';

// These are synthetic two-exchange fixtures, not snapshots of what the
// installed controller emits. Each scenario still carries per-exchange account
// states (Lighter down = Lighter 'unavailable') and the aggregate-completeness
// metadata the aggregated stream delivers with the combined account.
export type PerpsAccountProviderStates = AccountState['providerStates'];

interface ExchangeAccount {
  total: string;
  marginUsed?: string;
  unrealizedPnl?: string;
  /** The venue's cross margin totals, when it reports them. */
  crossMarginSummary?: AccountState['crossMarginSummary'];
  /** Spot USDC counted as cross collateral. `undefined` is not known yet. */
  spotCollateral?: string;
}

interface Scenario {
  /** Account per exchange. A missing exchange has no data. */
  balances: Partial<Record<PerpsProviderType, ExchangeAccount>>;
  markets: PerpsMarketData[];
  positions?: Position[];
  /**
   * Venue whose read failed or has not reported (TAT-4407). Its balances
   * contribute nothing, so the combined total is a partial subtotal.
   */
  downVenue?: PerpsProviderType;
}

const eth = (providerId: PerpsProviderType): PerpsMarketData =>
  createEthMarketForViews({ providerId });

const SCENARIOS = {
  bothFunded: {
    balances: { hyperliquid: { total: '100' }, lighter: { total: '50' } },
    markets: [
      eth('hyperliquid'),
      createBtcMarketForViews({ providerId: 'lighter' }),
    ],
  },
  oneFunded: {
    balances: { hyperliquid: { total: '100' }, lighter: { total: '0' } },
    markets: [
      eth('hyperliquid'),
      createBtcMarketForViews({ providerId: 'lighter' }),
    ],
  },
  // Both exchanges reported and neither holds funds.
  noneFunded: {
    balances: { hyperliquid: { total: '0' }, lighter: { total: '0' } },
    markets: [
      eth('hyperliquid'),
      createBtcMarketForViews({ providerId: 'lighter' }),
    ],
  },
  sameMarketOnBoth: {
    balances: {
      hyperliquid: { total: '100' },
      lighter: { total: '50', marginUsed: '8.33', unrealizedPnl: '1' },
    },
    markets: [eth('hyperliquid'), eth('lighter')],
    positions: [
      createLongPositionForViews({
        providerId: 'lighter',
        size: '0.01',
        positionValue: '25',
        marginUsed: '8.33',
        unrealizedPnl: '1',
      }),
    ],
  },
  // Hyperliquid holds a cross position and reports its cross margin totals:
  // maintenance 250 on an account value of 1,000 is a 25% account ratio.
  crossOnHyperliquid: {
    balances: {
      hyperliquid: {
        total: '1000',
        marginUsed: '400',
        crossMarginSummary: {
          accountValue: '1000',
          maintenanceMargin: '250',
          marginUsed: '400',
          notional: '2000',
        },
        spotCollateral: '0',
      },
      lighter: { total: '50' },
    },
    markets: [
      eth('hyperliquid'),
      createBtcMarketForViews({ providerId: 'lighter' }),
    ],
    positions: [
      createLongPositionForViews({
        providerId: 'hyperliquid',
        leverage: { value: 5, type: 'cross' },
      }),
    ],
  },
  // Only one exchange reports (Lighter has no account entry), so the home
  // balance sheet keeps the full single-pool layout.
  hyperliquidOnly: {
    balances: { hyperliquid: { total: '70' } },
    markets: [eth('hyperliquid')],
  },
  lighterDown: {
    balances: { hyperliquid: { total: '100' } },
    markets: [eth('hyperliquid')],
    downVenue: 'lighter',
  },
} satisfies Record<string, Scenario>;

export type PerpsTwoExchangeScenario = keyof typeof SCENARIOS;

/**
 * Render options for a user with Hyperliquid and Lighter both enabled:
 * `renderPerpsHomeView(perpsTwoExchangeState('bothFunded'))`.
 * Also call `withLighterBuildEnabled()` in the describe block.
 */
export const perpsTwoExchangeState = (
  name: PerpsTwoExchangeScenario,
): {
  overrides: DeepPartial<RootState>;
  streamOverrides: PerpsStreamOverrides;
} => {
  const {
    balances,
    markets,
    positions = [],
    downVenue,
  }: Scenario = SCENARIOS[name];
  const entries = Object.entries(balances) as [
    PerpsProviderType,
    ExchangeAccount,
  ][];
  const sum = (
    pick: (account: ExchangeAccount) => string | undefined,
  ): number =>
    entries.reduce((acc, [, account]) => acc + Number(pick(account) ?? 0), 0);
  const total = sum((account) => account.total);
  const marginUsed = sum((account) => account.marginUsed);
  const unrealizedPnl = sum((account) => account.unrealizedPnl);

  // The aggregated account carries one entry per venue: `available` venues
  // contribute their snapshot, a down venue contributes no verdict, and the
  // aggregate metadata marks the combined totals as a subtotal.
  const venueOrder = [
    ...new Set([
      ...entries.map(([provider]) => provider),
      ...(downVenue ? [downVenue] : []),
    ]),
  ];
  const providerStates: PerpsAccountProviderStates = {};
  const availableProviders: PerpsProviderType[] = [];
  const unavailableProviders: PerpsProviderType[] = [];
  for (const provider of venueOrder) {
    const account = balances[provider];
    if (provider === downVenue || !account) {
      unavailableProviders.push(provider);
      providerStates[provider] = {
        status: 'unavailable',
        providerId: provider,
      };
      continue;
    }
    availableProviders.push(provider);
    providerStates[provider] = {
      status: 'available',
      providerId: provider,
      state: {
        ...createFundedAccountForViews(account.total),
        marginUsed: account.marginUsed ?? '0',
        unrealizedPnl: account.unrealizedPnl ?? '0',
        ...(account.crossMarginSummary
          ? { crossMarginSummary: account.crossMarginSummary }
          : {}),
        ...(account.spotCollateral === undefined
          ? {}
          : { spotCollateral: account.spotCollateral }),
      },
    };
  }
  const aggregate: AccountAggregateMetadata = {
    status: unavailableProviders.length > 0 ? 'partial' : 'complete',
    availableProviders,
    unavailableProviders,
    pendingProviders: [],
  };

  return {
    overrides: {
      engine: {
        backgroundState: {
          PerpsController: {
            activeProvider: 'aggregated',
            // Grouped market rows display the default venue's data; without
            // this the venue-filter selector cannot resolve the display row.
            defaultProvider: 'hyperliquid',
            isEligible: true,
            isFirstTimeUser: { mainnet: false, testnet: false },
            perpsBalances: Object.fromEntries(
              entries.map(([provider, account]) => [
                provider,
                {
                  totalBalance: account.total,
                  unrealizedPnl: account.unrealizedPnl ?? '0',
                  accountValue1dAgo: account.total,
                  lastUpdated: 0,
                },
              ]),
            ),
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsLighterProviderEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    },
    streamOverrides: {
      account: {
        ...createFundedAccountForViews(String(total)),
        spendableBalance: String(Number((total - marginUsed).toFixed(2))),
        withdrawableBalance: String(Number((total - marginUsed).toFixed(2))),
        marginUsed: String(marginUsed),
        unrealizedPnl: String(unrealizedPnl),
        providerStates,
        aggregate,
      },
      aggregate,
      positions,
      orders: [],
      marketData: markets,
    },
  };
};
