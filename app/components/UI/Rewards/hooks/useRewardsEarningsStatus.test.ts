import type { EarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { rewardsEarningsStatus } from './useRewardsEarningsStatus';

const ONE_DOLLAR = '1000000';
const UNDER_DOLLAR = '999999';

function summary(
  options: {
    cashback?: string;
    pending?: string;
    held?: string;
    blocked?: string;
    claimed?: string;
    lifetime?: string;
  } = {},
): EarningsSummaryDto {
  const cashback = options.cashback ?? '0';
  return {
    lifetime_total: options.lifetime ?? '0',
    window: null,
    claimable: cashback,
    held: options.held,
    blocked: options.blocked,
    pending: options.pending ?? '0',
    claimed: options.claimed ?? '0',
    voided: '0',
    minimum_musd_base_units: ONE_DOLLAR,
    pairing_pending: false,
    self_earned: {
      lifetime: '0',
      pending: '0',
      claimed: '0',
      voided: '0',
      by_claim_family: {
        REFERRAL_TRADE_FEE_CASHBACK: {
          lifetime: '0',
          claimable: cashback,
          pending: '0',
          claimed: '0',
          voided: '0',
          by_address: [],
        },
      },
    },
    earned_by_others: {
      lifetime: '0',
      pending: '0',
      claimed: '0',
      voided: '0',
      by_claim_family: {
        REFERRAL_REV_SHARE: {
          lifetime: '0',
          claimable: '0',
          pending: '0',
          claimed: '0',
          voided: '0',
        },
      },
    },
  };
}

describe('rewardsEarningsStatus', () => {
  it('shows nothing without a summary', () => {
    const empty = {
      showClaimIndicator: false,
      unclaimedBaseUnits: undefined,
      hasUnclaimedOrHasClaimed: false,
    };

    expect(rewardsEarningsStatus(null)).toEqual(empty);
    expect(rewardsEarningsStatus(undefined)).toEqual(empty);
  });

  it('lights the indicator at the claim minimum', () => {
    const status = rewardsEarningsStatus(summary({ cashback: ONE_DOLLAR }));

    expect(status).toEqual({
      showClaimIndicator: true,
      unclaimedBaseUnits: ONE_DOLLAR,
      hasUnclaimedOrHasClaimed: true,
    });
  });

  it('shows a balance under the minimum without the indicator', () => {
    const status = rewardsEarningsStatus(summary({ cashback: UNDER_DOLLAR }));

    expect(status).toEqual({
      showClaimIndicator: false,
      unclaimedBaseUnits: UNDER_DOLLAR,
      hasUnclaimedOrHasClaimed: true,
    });
  });

  it('lights the indicator when an open income route is held for tax', () => {
    const held = summary({ held: ONE_DOLLAR });
    const revShare = held.earned_by_others.by_claim_family.REFERRAL_REV_SHARE;
    if (revShare) {
      revShare.held = ONE_DOLLAR;
      revShare.blocking_reason = 'TAX_DETERMINATION_REQUIRED';
    }

    const openRoute = rewardsEarningsStatus(held, { includeRevShare: true });
    const closedRoute = rewardsEarningsStatus(held);

    expect(openRoute.showClaimIndicator).toBe(true);
    expect(closedRoute.showClaimIndicator).toBe(false);
    expect(openRoute.unclaimedBaseUnits).toBe(ONE_DOLLAR);
  });

  it('adds claimable, pending, held and blocked into the unclaimed balance', () => {
    const status = rewardsEarningsStatus(
      summary({
        cashback: '2000000',
        pending: '300000',
        held: '40000',
        blocked: '5000',
        claimed: '9000000',
        lifetime: '11345000',
      }),
    );

    expect(status.unclaimedBaseUnits).toBe('2345000');
  });

  it('leaves claimed earnings out of the balance but keeps the row', () => {
    const status = rewardsEarningsStatus(
      summary({ claimed: '3000000', lifetime: '3000000' }),
    );

    expect(status).toEqual({
      showClaimIndicator: false,
      unclaimedBaseUnits: '0',
      hasUnclaimedOrHasClaimed: true,
    });
  });

  it('hides a profile with no balance and no claim', () => {
    const status = rewardsEarningsStatus(summary());

    expect(status.hasUnclaimedOrHasClaimed).toBe(false);
  });
});
