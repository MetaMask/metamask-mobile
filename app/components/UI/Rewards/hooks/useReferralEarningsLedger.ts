import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setReferralEarningsLedger } from '../../../../reducers/rewardsMoney';
import { selectReferralEarningsLedger } from '../../../../reducers/rewardsMoney/selectors';
import type { RootState } from '../../../../reducers';
import type {
  EarningOriginType,
  LedgerEarningEntryDto,
} from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { createEarningsLedgerFetchPage } from './createEarningsLedgerFetchPage';
import {
  useCursorPaginatedList,
  type UseCursorPaginatedListResult,
} from './useCursorPaginatedList';

/**
 * The earnings the referral page lists: what other people's trades paid the
 * profile as their referrer.
 */
export const REFERRAL_LEDGER_ORIGIN_TYPES: EarningOriginType[] = [
  'REFERRAL_REV_SHARE',
];

export type UseReferralEarningsLedgerResult =
  UseCursorPaginatedListResult<LedgerEarningEntryDto>;

const fetchPage = createEarningsLedgerFetchPage(REFERRAL_LEDGER_ORIGIN_TYPES);

/**
 * Referral earnings, newest first. Claim rows stay out: this page lists what
 * was earned, and the full history screen lists payouts.
 *
 * The first page is kept in Redux, so a return to the page shows the last
 * list at once while the server answers. A cold load with nothing stored
 * still shows the skeleton.
 */
export const useReferralEarningsLedger = (
  profileId: string | undefined,
  { enabled = true }: { enabled?: boolean } = {},
): UseReferralEarningsLedgerResult => {
  const dispatch = useDispatch();
  const cachedItems = useSelector((state: RootState) =>
    selectReferralEarningsLedger(state, profileId),
  );

  const onFirstPage = useCallback(
    (items: LedgerEarningEntryDto[]) => {
      if (!profileId) {
        return;
      }
      dispatch(setReferralEarningsLedger({ profileId, items }));
    },
    [dispatch, profileId],
  );

  return useCursorPaginatedList<LedgerEarningEntryDto>({
    enabled: Boolean(profileId) && enabled,
    resetKey: `${profileId ?? ''}:referral-earnings`,
    cachedItems,
    fetchPage,
    onFirstPage,
    errorMessage: 'Failed to fetch referral earnings',
    feature: 'rewards-money',
    laterPageRetryLimit: 1,
  });
};
