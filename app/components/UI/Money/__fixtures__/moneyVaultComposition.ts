import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';

type VaultCompositionComponent = VaultCompositionResponse['components'][number];

export const createVaultCompositionComponent = (
  overrides: Partial<VaultCompositionComponent> = {},
): VaultCompositionComponent => ({
  component_key: 'direct_idle_musd',
  label: 'Idle mUSD',
  protocol: 'liquidity_buffer',
  assets: [
    {
      asset_symbol: 'mUSD',
      asset_id: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      amount: '1',
      value_usd: '1',
    },
  ],
  position_asset: {
    asset_symbol: 'mUSD',
    asset_id: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
  },
  allocation_value_usd: '1',
  allocation_fraction: '1',
  organic_supply_apy: '0',
  incentive_apr: null,
  estimated_total_annual_rate: null,
  weighted_organic_apy_contribution: '0',
  weighted_incentive_apr_contribution: null,
  campaign_ends_at: null,
  source_links: [],
  ...overrides,
});

export const moneyVaultCompositionResponse: VaultCompositionResponse = {
  chain_id: 143,
  vault_address: '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae',
  vault_key: 'standard',
  boundary_at: '2026-11-26T00:00:00Z',
  as_of_block: 123456,
  as_of_timestamp: '2026-11-26T00:00:00Z',
  snapshot_id: 'snapshot-1',
  snapshot_published_at: '2026-11-26T00:05:00Z',
  incentive_data_status: 'available',
  incentives_fetched_at: '2026-11-26T00:01:00Z',
  incentive_unavailable_reason: null,
  data_freshness: 'live',
  snapshot_lag_seconds: 0,
  stale_reason: null,
  nav_usd: '100',
  fees: {
    platform_fee_bps: 100,
    performance_fee_bps: 1000,
  },
  prices: [],
  components: [
    {
      component_key: 'direct_idle_usdc',
      label: 'Liquidity buffer',
      protocol: 'liquidity_buffer',
      assets: [
        {
          asset_symbol: 'USDC',
          asset_id:
            'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
          amount: '40',
          value_usd: '40',
        },
      ],
      position_asset: {
        asset_symbol: 'USDC',
        asset_id: 'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
      },
      allocation_value_usd: '40',
      allocation_fraction: '0.4',
      organic_supply_apy: '0',
      incentive_apr: null,
      estimated_total_annual_rate: '0',
      weighted_organic_apy_contribution: '0',
      weighted_incentive_apr_contribution: null,
      campaign_ends_at: null,
      source_links: [],
    },
    {
      component_key: 'aave_v3_musd',
      label: 'Aave mUSD',
      protocol: 'aave_v3',
      assets: [
        {
          asset_symbol: 'mUSD',
          asset_id:
            'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
          amount: '60',
          value_usd: '60',
        },
      ],
      position_asset: {
        asset_symbol: 'aMonmUSD',
        asset_id: 'eip155:143/erc20:0xdbb2e1b6bc94328df2662a1796ab6a23fcde3199',
      },
      allocation_value_usd: '60',
      allocation_fraction: '0.6',
      organic_supply_apy: '0.052',
      incentive_apr: '0.01',
      estimated_total_annual_rate: '0.062',
      weighted_organic_apy_contribution: '0.0312',
      weighted_incentive_apr_contribution: '0.006',
      campaign_ends_at: null,
      source_links: [],
    },
  ],
  protocols: [],
  markets: [],
  reconciliation: {
    allocation_delta_usd: '0',
    accountant_implied_aum_usd: '100',
    accountant_aum_delta_usd: '0',
    accountant_aum_delta_fraction: '0',
    weighted_gross_organic_apy: '0.0312',
    weighted_incentive_apr: '0.006',
    warning: null,
  },
  yield_breakdown: {
    status: 'available',
    unavailable_reason: null,
    window_start: '2026-11-19T00:00:00Z',
    window_end: '2026-11-26T00:00:00Z',
    headline_net_rate: '0.0412',
    organic_net_rate: '0.0312',
    incentives_residual_rate: '0.01',
    organic_snapshots_in_window: 7,
  },
};
