import {
  getRewardsTabContentState,
  type CandidateSubscriptionId,
} from './rewardsTabContentState';

const buildInput = ({
  isVersionBlocked = false,
  subscriptionId = null as string | null,
  candidateSubscriptionId = 'pending' as CandidateSubscriptionId,
  moneyEnabled = false,
  moneyReferralResolved = false,
} = {}) => ({
  isVersionBlocked,
  subscriptionId,
  candidateSubscriptionId,
  moneyEnabled,
  moneyReferralResolved,
});

describe('getRewardsTabContentState', () => {
  it('treats version-blocked clients as ready with update_required', () => {
    const result = getRewardsTabContentState(
      buildInput({
        isVersionBlocked: true,
        subscriptionId: null,
        candidateSubscriptionId: 'pending',
      }),
    );

    expect(result).toEqual({
      status: 'ready',
      variant: 'update_required',
    });
  });

  it('treats enrolled users as ready with dashboard', () => {
    const result = getRewardsTabContentState(
      buildInput({
        subscriptionId: 'sub-1',
        candidateSubscriptionId: 'pending',
      }),
    );

    expect(result).toEqual({ status: 'ready', variant: 'dashboard' });
  });

  it('waits on candidate subscription while pending', () => {
    const result = getRewardsTabContentState(
      buildInput({
        subscriptionId: null,
        candidateSubscriptionId: 'pending',
      }),
    );

    expect(result).toEqual({
      status: 'pending',
      reason: 'candidate_subscription',
    });
  });

  it('waits on candidate subscription while retrying', () => {
    const result = getRewardsTabContentState(
      buildInput({
        subscriptionId: null,
        candidateSubscriptionId: 'retry',
      }),
    );

    expect(result).toEqual({
      status: 'pending',
      reason: 'candidate_subscription',
    });
  });

  it('treats resolved candidate error as the points dashboard', () => {
    const result = getRewardsTabContentState(
      buildInput({
        subscriptionId: null,
        candidateSubscriptionId: 'error',
      }),
    );

    expect(result).toEqual({ status: 'ready', variant: 'dashboard' });
  });

  it('treats null candidate (post-resolve clear) as the points dashboard', () => {
    const result = getRewardsTabContentState(
      buildInput({
        subscriptionId: null,
        candidateSubscriptionId: null,
      }),
    );

    expect(result).toEqual({ status: 'ready', variant: 'dashboard' });
  });

  describe('rewards money referral', () => {
    it('waits while the money referral persona is unresolved', () => {
      const result = getRewardsTabContentState(
        buildInput({
          moneyEnabled: true,
          moneyReferralResolved: false,
          candidateSubscriptionId: 'error',
        }),
      );

      expect(result).toEqual({
        status: 'pending',
        reason: 'money_referral',
      });
    });

    it('waits on the money referral persona even for enrolled users', () => {
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: 'sub-1',
          candidateSubscriptionId: null,
          moneyEnabled: true,
          moneyReferralResolved: false,
        }),
      );

      expect(result).toEqual({
        status: 'pending',
        reason: 'money_referral',
      });
    });

    it('lets version-blocked win over an unresolved money referral', () => {
      const result = getRewardsTabContentState(
        buildInput({
          isVersionBlocked: true,
          moneyEnabled: true,
          moneyReferralResolved: false,
        }),
      );

      expect(result).toEqual({
        status: 'ready',
        variant: 'update_required',
      });
    });

    it('lets version-blocked win over a resolved money referral', () => {
      const result = getRewardsTabContentState(
        buildInput({
          isVersionBlocked: true,
          moneyEnabled: true,
          moneyReferralResolved: true,
        }),
      );

      expect(result).toEqual({
        status: 'ready',
        variant: 'update_required',
      });
    });

    it('routes every resolved persona to the money dashboard, plain included', () => {
      // A referrer, a referee, a plain user, and a user with no profile or a
      // failed fetch all resolve to the same home; the dashboard picks its tabs.
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: null,
          candidateSubscriptionId: 'pending',
          moneyEnabled: true,
          moneyReferralResolved: true,
        }),
      );

      expect(result).toEqual({
        status: 'ready',
        variant: 'money_dashboard',
      });
    });

    it('routes an enrolled user to the money dashboard, not the points dashboard', () => {
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: 'sub-1',
          candidateSubscriptionId: null,
          moneyEnabled: true,
          moneyReferralResolved: true,
        }),
      );

      expect(result).toEqual({
        status: 'ready',
        variant: 'money_dashboard',
      });
    });

    it('does not wait on the candidate subscription once money is resolved', () => {
      // The Money dashboard holds its own skeleton until the subscription is known.
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: null,
          candidateSubscriptionId: 'retry',
          moneyEnabled: true,
          moneyReferralResolved: true,
        }),
      );

      expect(result).toEqual({
        status: 'ready',
        variant: 'money_dashboard',
      });
    });

    it('never waits on the money referral when money is disabled', () => {
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: 'sub-1',
          candidateSubscriptionId: null,
          moneyEnabled: false,
          moneyReferralResolved: false,
        }),
      );

      expect(result).toEqual({ status: 'ready', variant: 'dashboard' });
    });

    it('keeps the candidate wait for the points dashboard when money is disabled', () => {
      const result = getRewardsTabContentState(
        buildInput({
          subscriptionId: null,
          candidateSubscriptionId: 'pending',
          moneyEnabled: false,
          moneyReferralResolved: true,
        }),
      );

      expect(result).toEqual({
        status: 'pending',
        reason: 'candidate_subscription',
      });
    });
  });
});
