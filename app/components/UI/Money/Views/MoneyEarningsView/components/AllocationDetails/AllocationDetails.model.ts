import type {
  ApyHistoryResponse,
  VaultCompositionResponse,
} from '@metamask/money-account-api-data-service';
import { parseApy, toApyPercent } from '../../../../utils/apy';

const BASIS_POINTS_PER_WHOLE = 10_000;

export interface AllocationDetailsModel {
  averageApyPercent: number | undefined;
  incentivesRatePercent: number | undefined;
  platformFeePercent: number | undefined;
  performanceFeePercent: number | undefined;
}

export const buildAllocationDetailsModel = (
  composition: VaultCompositionResponse | undefined,
  historicalApyData: ApyHistoryResponse | undefined,
): AllocationDetailsModel => {
  const thirtyDayPeriod = historicalApyData?.vaults[0]?.periods['30d'];

  const averageApy =
    thirtyDayPeriod?.status === 'available'
      ? parseApy(thirtyDayPeriod.average_apy)
      : undefined;

  const incentivesRate =
    composition?.yield_breakdown.status === 'available'
      ? parseApy(composition.yield_breakdown.incentives_residual_rate)
      : undefined;

  const platformFee = composition
    ? composition.fees.platform_fee_bps / BASIS_POINTS_PER_WHOLE
    : undefined;

  const performanceFee = composition
    ? composition.fees.performance_fee_bps /
      (BASIS_POINTS_PER_WHOLE + composition.fees.performance_fee_bps)
    : undefined;

  return {
    averageApyPercent: toApyPercent(averageApy),
    incentivesRatePercent: toApyPercent(incentivesRate),
    platformFeePercent: toApyPercent(platformFee),
    performanceFeePercent: toApyPercent(performanceFee),
  };
};
