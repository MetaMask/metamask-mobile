import type {
  ApyHistoryAvailablePeriod,
  ApyHistoryResponse,
  ApyHistoryUnavailablePeriod,
  VaultCompositionResponse,
} from '@metamask/money-account-api-data-service';
import { moneyVaultCompositionResponse } from '../../../../__fixtures__/moneyVaultComposition';
import { buildAllocationDetailsModel } from './AllocationDetails.model';

const createApyHistoryResponse = (
  averageApy: string | null,
): ApyHistoryResponse => {
  const period: ApyHistoryAvailablePeriod | ApyHistoryUnavailablePeriod =
    averageApy === null
      ? {
          status: 'unavailable',
          start_timestamp: '2026-10-27T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          previous_start_timestamp: '2026-09-27T00:00:00Z',
          previous_end_timestamp: '2026-10-27T00:00:00Z',
          average_apy: null,
          realized_period_apy: null,
          previous_average_apy: null,
          absolute_change: null,
          relative_change: null,
          direction: null,
          unavailable_reason: 'insufficient period history',
        }
      : {
          status: 'available',
          start_timestamp: '2026-10-27T00:00:00Z',
          end_timestamp: '2026-11-26T00:00:00Z',
          previous_start_timestamp: '2026-09-27T00:00:00Z',
          previous_end_timestamp: '2026-10-27T00:00:00Z',
          average_apy: averageApy,
          realized_period_apy: averageApy,
          previous_average_apy: null,
          absolute_change: null,
          relative_change: null,
          direction: null,
          unavailable_reason: null,
        };

  return {
    chain_id: 143,
    vaults: [
      {
        vault_key: 'money',
        vault_address: '0x0000000000000000000000000000000000000000',
        daily_apy: [],
        periods: {
          '7d': period,
          '30d': period,
          '90d': period,
          '180d': period,
        },
      },
    ],
  };
};

describe('buildAllocationDetailsModel', () => {
  it('maps API rates and fees to display percentages', () => {
    expect(
      buildAllocationDetailsModel(
        moneyVaultCompositionResponse,
        createApyHistoryResponse('0.05234'),
      ),
    ).toEqual({
      averageApyPercent: 5.2,
      incentivesRatePercent: 1,
      platformFeePercent: 1,
      performanceFeePercent: 9.1,
    });
  });

  it('preserves signed, zero, and gross-to-net fee semantics', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      fees: {
        platform_fee_bps: 0,
        performance_fee_bps: 1111,
      },
      yield_breakdown: {
        status: 'available',
        unavailable_reason: null,
        window_start: '2026-11-19T00:00:00Z',
        window_end: '2026-11-26T00:00:00Z',
        headline_net_rate: '0.0412',
        organic_net_rate: '0.0312',
        incentives_residual_rate: '-0.01234',
        organic_snapshots_in_window: 7,
      },
    };

    expect(
      buildAllocationDetailsModel(composition, createApyHistoryResponse('0')),
    ).toEqual({
      averageApyPercent: 0,
      incentivesRatePercent: -1.2,
      platformFeePercent: 0,
      performanceFeePercent: 10,
    });
  });

  it('returns undefined percentages when source data is unavailable', () => {
    const composition: VaultCompositionResponse = {
      ...moneyVaultCompositionResponse,
      yield_breakdown: {
        status: 'unavailable',
        unavailable_reason: 'insufficient_snapshots',
        window_start: null,
        window_end: null,
        headline_net_rate: null,
        organic_net_rate: null,
        incentives_residual_rate: null,
        organic_snapshots_in_window: 3,
      },
    };

    expect(
      buildAllocationDetailsModel(composition, createApyHistoryResponse(null)),
    ).toEqual({
      averageApyPercent: undefined,
      incentivesRatePercent: undefined,
      platformFeePercent: 1,
      performanceFeePercent: 9.1,
    });
  });

  it('returns an empty model while both requests are unresolved', () => {
    expect(buildAllocationDetailsModel(undefined, undefined)).toEqual({
      averageApyPercent: undefined,
      incentivesRatePercent: undefined,
      platformFeePercent: undefined,
      performanceFeePercent: undefined,
    });
  });
});
