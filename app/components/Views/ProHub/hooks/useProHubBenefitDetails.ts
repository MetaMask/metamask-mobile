import { useMemo } from 'react';
import { strings } from '../../../../../locales/i18n';
import {
  MOCK_TRADE_ALLOWANCES,
  type TradeAllowanceId,
} from '../ProHub.constants';
import { getUsed } from '../components/MemberPricingOnTrades/TradeAllowanceRow.utils';
import {
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from './useMoneyAccountPlusBenefits';

export interface AllowanceDetails {
  used: number;
  allowance: number;
  left: number;
}

export interface ProHubBenefitDetails {
  /** Day the allowance resets, such as `Jul 20, 2027`. */
  resetDate: string;
  getAllowance: (id: TradeAllowanceId) => AllowanceDetails;
}

/**
 * Allowance usage and reset date for the benefit detail screens.
 *
 * The plan default is a fallback only when the benefits are Ready and not
 * paused. Otherwise a missing allowance shows as zero, so an unknown or paused
 * plan never shows a fee-free allowance that is not real.
 */
export const useProHubBenefitDetails = (): ProHubBenefitDetails => {
  const { items, resetsOn, status, benefitsPaused } =
    useMoneyAccountPlusBenefits();
  const canUseFallback =
    status === MoneyAccountPlusBenefitsStatus.Ready && !benefitsPaused;

  return useMemo(
    () => ({
      resetDate: resetsOn ?? strings('pro_hub.details.reset_next_period'),
      getAllowance: (id) => {
        if (benefitsPaused) {
          return { used: 0, allowance: 0, left: 0 };
        }

        const item = items.find((candidate) => candidate.id === id);
        const fallback = canUseFallback
          ? MOCK_TRADE_ALLOWANCES.find((candidate) => candidate.id === id)
          : undefined;
        const allowance = item?.allowance ?? fallback?.allowance ?? 0;
        // An exhausted meter counts as fully used, as on the Pro Hub rows.
        const used = item ? getUsed(item) : 0;

        return { used, allowance, left: Math.max(allowance - used, 0) };
      },
    }),
    [items, resetsOn, canUseFallback, benefitsPaused],
  );
};
