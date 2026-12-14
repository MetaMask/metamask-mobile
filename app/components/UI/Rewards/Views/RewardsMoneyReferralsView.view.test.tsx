import {
  renderMoneyReferralsView,
  resetMoneyEngineMock,
} from '../../../../../tests/component-view/renderers/rewardsMoney';
import {
  referralEarningRow,
  REWARDS_MONEY_PROFILE_ID,
} from '../../../../../tests/component-view/presets/rewardsMoney';
import { selectReferralEarningsLedger } from '../../../../reducers/rewardsMoney/selectors';
import { waitFor } from '../../../../../tests/component-view/render';

const REFERRAL_EARNING_ROW = referralEarningRow(1);

describe('RewardsMoneyReferralsView (component-view)', () => {
  beforeEach(() => {
    resetMoneyEngineMock();
  });

  it('shows the cached referral earnings list while the first page refetches', () => {
    const { getByTestId, queryByTestId } = renderMoneyReferralsView({
      persona: 'referrer',
      referralEarningsLedger: [REFERRAL_EARNING_ROW],
      cashback: 'pending',
    });

    expect(getByTestId('trading-activity-list-view')).toBeTruthy();
    expect(queryByTestId('trading-activity-skeleton')).toBeNull();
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
