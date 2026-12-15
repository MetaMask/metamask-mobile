import type { EarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { selectRewardsMoneyControllerEnabled } from '../../../../selectors/featureFlagController/rewardsMoneyController';
import { selectSessionProfileId } from '../../../../selectors/identity';
import {
  rewardsEarningsStatus,
  useRewardsEarningsStatus,
} from './useRewardsEarningsStatus';
import { useClaimMechanisms } from './useFollowTradeClaimOpen';
import { useEarningsSummary } from './useEarningsSummary';

jest.mock('./useEarningsSummary', () => ({ useEarningsSummary: jest.fn() }));
jest.mock('./useFollowTradeClaimOpen', () => ({
  useClaimMechanisms: jest.fn(),
}));
jest.mock('../../../../selectors/identity', () => ({
  selectSessionProfileId: jest.fn(),
}));
jest.mock(
  '../../../../selectors/featureFlagController/rewardsMoneyController',
  () => ({
    selectRewardsMoneyControllerEnabled: jest.fn(),
  }),
);
// The real check reads the build environment. A present link counts as on.
jest.mock('../utils/taxDocumentation', () => ({
  ...jest.requireActual('../utils/taxDocumentation'),
  isTaxFlowEnabled: (url: string | undefined) => Boolean(url),
}));

const PROFILE_ID = 'profile-a';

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
      claimableBaseUnits: undefined,
    };

    expect(rewardsEarningsStatus(null)).toEqual(empty);
    expect(rewardsEarningsStatus(undefined)).toEqual(empty);
  });

  it('lights the indicator at the claim minimum', () => {
    const status = rewardsEarningsStatus(
      summary({ cashback: ONE_DOLLAR, lifetime: ONE_DOLLAR }),
    );

    expect(status).toEqual({
      showClaimIndicator: true,
      claimableBaseUnits: ONE_DOLLAR,
    });
  });

  it('reports nothing claimable under the claim minimum', () => {
    const status = rewardsEarningsStatus(
      summary({ cashback: UNDER_DOLLAR, lifetime: UNDER_DOLLAR }),
    );

    // The Earnings tab shows this as Pending, so the row does not count it.
    expect(status).toEqual({
      showClaimIndicator: false,
      claimableBaseUnits: '0',
    });
  });

  it('reports nothing claimable once everything has been claimed', () => {
    const status = rewardsEarningsStatus(
      summary({ claimed: '3000000', lifetime: '3000000' }),
    );

    expect(status).toEqual({
      showClaimIndicator: false,
      claimableBaseUnits: '0',
    });
  });

  it('leaves claimed, pending, held and blocked amounts out of the claimable amount', () => {
    const status = rewardsEarningsStatus(
      summary({
        cashback: ONE_DOLLAR,
        claimed: '3000000',
        pending: '2000000',
        held: '4000000',
        blocked: '5000000',
        lifetime: '15000000',
      }),
    );

    expect(status.claimableBaseUnits).toBe(ONE_DOLLAR);
  });

  it('lights the indicator when an open income route is held for tax', () => {
    const held = heldRevShare();

    const openRoute = rewardsEarningsStatus(held, { includeRevShare: true });
    const closedRoute = rewardsEarningsStatus(held);

    expect(openRoute.showClaimIndicator).toBe(true);
    expect(closedRoute.showClaimIndicator).toBe(false);
  });
});

function heldRevShare(): EarningsSummaryDto {
  const held = summary({ held: ONE_DOLLAR, lifetime: ONE_DOLLAR });
  const revShare = held.earned_by_others.by_claim_family.REFERRAL_REV_SHARE;
  if (revShare) {
    revShare.held = ONE_DOLLAR;
    revShare.blocking_reason = 'TAX_DETERMINATION_REQUIRED';
  }
  return held;
}

describe('useRewardsEarningsStatus', () => {
  const mockEnabled = jest.mocked(selectRewardsMoneyControllerEnabled);
  const mockSessionProfileId = jest.mocked(selectSessionProfileId);

  function render(
    rewardsMoney: {
      summary?: EarningsSummaryDto | null;
      summaryError?: boolean;
      taxFormUrl?: string;
      revShareClaimOpen?: boolean;
    } = {},
  ) {
    const state = {
      rewardsMoney: {
        earningsSummary: {
          [PROFILE_ID]: {
            data: rewardsMoney.summary ?? null,
            loading: false,
            error: rewardsMoney.summaryError ?? false,
          },
        },
        referralMe: rewardsMoney.taxFormUrl
          ? {
              [PROFILE_ID]: {
                data: {
                  localized_text: { taxFormUrl: rewardsMoney.taxFormUrl },
                },
                loading: false,
                error: false,
              },
            }
          : {},
        commissionMechanisms: rewardsMoney.revShareClaimOpen
          ? { [PROFILE_ID]: { REFERRAL_REV_SHARE: { claim_open: true } } }
          : {},
      },
    };
    return renderHookWithProvider(() => useRewardsEarningsStatus(), {
      state,
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockEnabled.mockReturnValue(true);
    mockSessionProfileId.mockReturnValue(PROFILE_ID);
  });

  it('loads the summary and the claim routes for the session profile', () => {
    render();

    expect(useEarningsSummary).toHaveBeenCalledWith(PROFILE_ID);
    expect(useClaimMechanisms).toHaveBeenCalledWith(PROFILE_ID);
  });

  it('requests nothing and shows nothing while the Rewards Money flag is off', () => {
    mockEnabled.mockReturnValue(false);

    const { result } = render({
      summary: summary({ cashback: ONE_DOLLAR, lifetime: ONE_DOLLAR }),
    });

    expect(useEarningsSummary).toHaveBeenCalledWith(undefined);
    expect(useClaimMechanisms).toHaveBeenCalledWith(undefined);
    expect(result.current).toEqual({
      showClaimIndicator: false,
      claimableBaseUnits: undefined,
    });
  });

  it('requests nothing without a session profile', () => {
    mockSessionProfileId.mockReturnValue(undefined);

    const { result } = render();

    expect(useEarningsSummary).toHaveBeenCalledWith(undefined);
    expect(useClaimMechanisms).toHaveBeenCalledWith(undefined);
    expect(result.current.claimableBaseUnits).toBeUndefined();
  });

  it('shows nothing before a summary is stored', () => {
    const { result } = render();

    expect(result.current).toEqual({
      showClaimIndicator: false,
      claimableBaseUnits: undefined,
    });
  });

  it('keeps showing the stored summary after a failed refresh', () => {
    const { result } = render({
      summary: summary({ cashback: ONE_DOLLAR, lifetime: ONE_DOLLAR }),
      summaryError: true,
    });

    expect(result.current).toEqual({
      showClaimIndicator: true,
      claimableBaseUnits: ONE_DOLLAR,
    });
  });

  it('lights the indicator for tax-held income once the tax link is stored', () => {
    const { result } = render({
      summary: heldRevShare(),
      taxFormUrl: 'https://tax.example/form',
      revShareClaimOpen: true,
    });

    expect(result.current.showClaimIndicator).toBe(true);
  });

  it('leaves tax-held income off until the tax link is stored', () => {
    const { result } = render({
      summary: heldRevShare(),
      revShareClaimOpen: true,
    });

    expect(result.current.showClaimIndicator).toBe(false);
    // Held for tax is not claimable, so it is not in the amount either.
    expect(result.current.claimableBaseUnits).toBe('0');
  });
});
