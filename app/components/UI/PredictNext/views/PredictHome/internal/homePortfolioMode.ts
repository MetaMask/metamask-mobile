import type { PredictAccountReadinessView } from '../../../accountReadiness';

/**
 * What Home's portfolio block shows, from Account Readiness alone:
 *
 * - `ready`: the balance and the portfolio actions.
 * - `checking`: a balance skeleton while the onboarding read answers.
 * - `check_failed`: the account status could not be read.
 * - `setup` and `ineligible`: neither; the onboarding banner speaks for the
 * account.
 *
 * A regional block replaces the balance on its own, whatever the mode.
 */
export type HomePortfolioMode =
  | 'ready'
  | 'checking'
  | 'check_failed'
  | 'setup'
  | 'ineligible';

export const getHomePortfolioMode = ({
  readiness,
  check,
}: PredictAccountReadinessView): HomePortfolioMode => {
  if (readiness === 'ready') {
    return 'ready';
  }
  if (readiness === 'ineligible') {
    return 'ineligible';
  }
  switch (check) {
    case 'checking':
      return 'checking';
    case 'failed':
    case 'unavailable':
      return 'check_failed';
    default:
      return 'setup';
  }
};
