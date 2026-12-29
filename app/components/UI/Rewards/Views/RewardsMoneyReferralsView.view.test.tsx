/**
 * Referral earnings list on the Money referrals screen, driven through real
 * Redux state: cached first-page rows show while the ledger refetches, and
 * fetched rows are persisted back to Redux.
 *
 * yarn jest -c jest.config.view.js app/components/UI/Rewards/Views/RewardsMoneyReferralsView.view.test.tsx --runInBand --coverage=false
 */
import '../../../../../tests/component-view/mocks';
import { waitFor } from '@testing-library/react-native';
import { renderMoneyReferralsView } from '../../../../../tests/component-view/renderers/rewardsMoney';
import {
  referralEarningRow,
  REWARDS_MONEY_PROFILE_ID,
} from '../../../../../tests/component-view/presets/rewardsMoney';
import { selectReferralEarningsLedger } from '../../../../reducers/rewardsMoney/selectors';
import { TRADING_ACTIVITY_LIST_SKELETON_TEST_IDS } from '../components/Money/TradingActivityListSkeleton.testIds';
import { EARNINGS_HISTORY_TEST_IDS } from '../components/Money/EarningsHistoryRows.testIds';
const REFERRAL_EARNING_ROW = referralEarningRow(1);

describe('RewardsMoneyReferralsView (component-view)', () => {
  it('shows the cached referral earnings list while the first page refetches', () => {
    const { getByTestId, queryByTestId } = renderMoneyReferralsView({
      persona: 'referrer',
      referralEarningsLedger: [REFERRAL_EARNING_ROW],
      cashback: 'pending',
    });

    expect(
      getByTestId(
        `${EARNINGS_HISTORY_TEST_IDS.ROW}-${REFERRAL_EARNING_ROW.id}`,
      ),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(TRADING_ACTIVITY_LIST_SKELETON_TEST_IDS.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('stores the fetched referral earnings first page in Redux', async () => {
    const { store } = renderMoneyReferralsView({
      persona: 'referrer',
      cashback: [REFERRAL_EARNING_ROW],
    });

    await waitFor(() => {
      expect(
        selectReferralEarningsLedger(
          store.getState(),
          REWARDS_MONEY_PROFILE_ID,
        ),
      ).toEqual([REFERRAL_EARNING_ROW]);
    });
  });
});
