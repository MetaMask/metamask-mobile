import { useMemo } from 'react';
import BigNumber from 'bignumber.js';
import { floorFiatForDisplay } from '../../../../UI/Money/utils/moneyFormatFiat';
import { useTokensSlice } from './slices/useTokensSlice';
import { useMoneySlice } from './slices/useMoneySlice';
import { usePerpsSlice } from './slices/usePerpsSlice';
import { usePredictSlice } from './slices/usePredictSlice';
import { useDefiSlice } from './slices/useDefiSlice';
import { useCollectiblesSlice } from './slices/useCollectiblesSlice';
import { useFiatNormalizer } from './useFiatNormalizer';
import { SLICE_ORDER } from '../constants';
import { computeAggregateHero24hDelta } from '../utils/aggregateHero24hDelta';
import {
  hasSliceValue,
  type BalanceSlice,
  type BreakdownData,
  type HeroData,
  type SliceData,
  type SliceKey,
} from '../types';

function computePercentages(
  slices: Record<SliceKey, BalanceSlice>,
  userCurrency: string,
): {
  slices: Record<SliceKey, SliceData>;
  totalFiat: number;
  displayTotalFiat: number;
} {
  // A `partial` slice still contributes real money to the total; only its
  // completeness claim is degraded (TAT-4407).
  const ready = SLICE_ORDER.filter((k) => hasSliceValue[slices[k].status]);
  // Money vault accounts are not part of AccountsController/account groups, so
  // the Money and Tokens slice sources are disjoint and can be summed directly.
  const totalFiat = ready.reduce((s, k) => s + slices[k].valueFiat, 0);
  // The hero text is the sum of the floored row values, so it matches what the
  // user can add up on screen.
  const displayTotalFiat = ready
    .reduce(
      (sum, k) =>
        sum.plus(floorFiatForDisplay(slices[k].valueFiat, userCurrency)),
      new BigNumber(0),
    )
    .toNumber();
  // Allocation represents positive holdings. Debt still reduces the hero's net
  // total, but cannot be used as the denominator for a proportional asset bar.
  const allocationTotalFiat = ready.reduce(
    (sum, key) => sum + Math.max(slices[key].valueFiat, 0),
    0,
  );

  const updated = {} as Record<SliceKey, SliceData>;
  for (const key of SLICE_ORDER) {
    updated[key] = {
      ...slices[key],
      percentOfTotal:
        allocationTotalFiat > 0 &&
        hasSliceValue[slices[key].status] &&
        slices[key].valueFiat > 0
          ? slices[key].valueFiat / allocationTotalFiat
          : 0,
    };
  }
  return { slices: updated, totalFiat, displayTotalFiat };
}

function aggregateStatus(
  slices: Record<SliceKey, SliceData>,
  totalFiat: number,
): HeroData['status'] {
  const eligibleSlices = SLICE_ORDER.filter(
    (k) => slices[k].status !== 'ineligible',
  );
  const hasReadySlice = eligibleSlices.some(
    (k) => hasSliceValue[slices[k].status],
  );
  const hasLoadingSlice = eligibleSlices.some(
    (k) => slices[k].status === 'loading',
  );

  // A zero-valued ready slice is not enough to conclude the portfolio is empty
  // while another eligible balance is still loading.
  if (hasReadySlice && (totalFiat !== 0 || !hasLoadingSlice)) {
    return eligibleSlices.some((key) => slices[key].status === 'partial')
      ? 'partial'
      : 'ready';
  }

  if (hasLoadingSlice) {
    return 'loading';
  }

  if (eligibleSlices.some((k) => slices[k].status === 'error')) {
    return 'error';
  }

  return 'ineligible';
}

export function useBalanceBreakdown(): BreakdownData {
  const { toUserCurrency, userCurrency } = useFiatNormalizer();
  const tokensSlice = useTokensSlice();
  const moneySlice = useMoneySlice(toUserCurrency);
  const perpsSlice = usePerpsSlice(toUserCurrency);
  const predictSlice = usePredictSlice(toUserCurrency);
  const defiSlice = useDefiSlice(toUserCurrency);
  const collectiblesSlice = useCollectiblesSlice(toUserCurrency);

  const slicesRaw: Record<SliceKey, BalanceSlice> = useMemo(
    () => ({
      tokens: tokensSlice,
      money: moneySlice,
      perps: perpsSlice,
      predict: predictSlice,
      defi: defiSlice,
      collectibles: collectiblesSlice,
    }),
    [
      tokensSlice,
      moneySlice,
      perpsSlice,
      predictSlice,
      defiSlice,
      collectiblesSlice,
    ],
  );

  const { slices, totalFiat, displayTotalFiat } = useMemo(
    () => computePercentages(slicesRaw, userCurrency),
    [slicesRaw, userCurrency],
  );

  const heroStatus = useMemo(
    () => aggregateStatus(slices, totalFiat),
    [slices, totalFiat],
  );
  const isHeroPartiallyLoaded = useMemo(
    () =>
      hasSliceValue[heroStatus] &&
      SLICE_ORDER.some((key) => slices[key].status === 'loading'),
    [heroStatus, slices],
  );
  const hasHeroErroredSlice = useMemo(
    () =>
      hasSliceValue[heroStatus] &&
      SLICE_ORDER.some((key) => slices[key].status === 'error'),
    [heroStatus, slices],
  );

  const hero = useMemo<HeroData>(() => {
    /** A missing Perps baseline must not turn session PnL into a “Today” value. */
    const PERPS_24H_BASELINE_EPS = 1e-6;
    const hasTrustworthyPerps24hBaseline =
      perpsSlice.valueFiat <= PERPS_24H_BASELINE_EPS ||
      (perpsSlice.value1dAgoFiat ?? 0) > PERPS_24H_BASELINE_EPS;

    const includePerpsContribution =
      perpsSlice.status === 'ready' &&
      perpsSlice.value1dAgoFiat !== undefined &&
      hasTrustworthyPerps24hBaseline;

    const perpsFiatContribution = includePerpsContribution
      ? perpsSlice.valueFiat - (perpsSlice.value1dAgoFiat ?? 0)
      : 0;

    return {
      totalFiat,
      displayTotalFiat,
      userCurrency,
      delta: computeAggregateHero24hDelta({
        totalFiat,
        tokensDelta: tokensSlice.delta,
        perpsFiatContribution,
        includePerpsContribution,
      }),
      status: heroStatus,
      isPartiallyLoaded: isHeroPartiallyLoaded,
      hasErroredSlice: hasHeroErroredSlice,
    };
  }, [
    totalFiat,
    displayTotalFiat,
    userCurrency,
    tokensSlice.delta,
    heroStatus,
    hasHeroErroredSlice,
    isHeroPartiallyLoaded,
    perpsSlice.status,
    perpsSlice.value1dAgoFiat,
    perpsSlice.valueFiat,
  ]);

  return { hero, slices };
}
