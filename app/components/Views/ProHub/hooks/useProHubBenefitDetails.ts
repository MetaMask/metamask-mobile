import { useMemo } from 'react';
import { strings } from '../../../../../locales/i18n';
import {
  MOCK_TRADE_ALLOWANCES,
  type TradeAllowanceId,
} from '../ProHub.constants';
import { useMoneyAccountPlusBenefits } from './useMoneyAccountPlusBenefits';

export interface AllowanceDetails {
  used: number;
  allowance: number;
  left: number;
}

export interface ProHubBenefitDetails {
  /** Text that follows "resets", such as `on Jul 20, 2027`. */
  resetPhrase: string;
  getAllowance: (id: TradeAllowanceId) => AllowanceDetails;
}

/**
 * Allowance usage and reset date for the benefit detail screens.
 *
 * Without a benefits snapshot, the allowance falls back to the plan default
 * with nothing used.
 */
export const useProHubBenefitDetails = (): ProHubBenefitDetails => {
  const { items, resetsOn } = useMoneyAccountPlusBenefits();

  return useMemo(
    () => ({
      resetPhrase: resetsOn
        ? strings('pro_hub.details.reset_on', { date: resetsOn })
        : strings('pro_hub.details.reset_next_period'),
      getAllowance: (id) => {
        const item = items.find((candidate) => candidate.id === id);
        const fallback = MOCK_TRADE_ALLOWANCES.find(
          (candidate) => candidate.id === id,
        );
        const allowance = item?.allowance ?? fallback?.allowance ?? 0;
        const used = item?.used ?? 0;

        return { used, allowance, left: Math.max(allowance - used, 0) };
      },
    }),
    [items, resetsOn],
  );
};
