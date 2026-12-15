import type { PredictAccountReadinessView } from '../../../accountReadiness';
import { PredictError, PredictErrorCode } from '../../../errors';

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

/** The values Predict Home Viewed's `balance_state` schema accepts. */
export type HomeBalanceState = 'ready' | 'loading' | 'error' | 'geo_blocked';

/**
 * Predict Home Viewed's `balance_state`: what the balance slot showed. It
 * follows the same decisions as the slot. An account that is not set up has
 * no balance to report, so it is `undefined` rather than the error its unread
 * balance would give; the schema has no value for it yet.
 */
export const getHomeBalanceState = ({
  isBlocked,
  portfolioMode,
  summary,
}: {
  isBlocked: boolean;
  portfolioMode: HomePortfolioMode;
  summary: { isPending: boolean; hasData: boolean; error: unknown };
}): HomeBalanceState | undefined => {
  if (isBlocked) {
    return 'geo_blocked';
  }
  if (portfolioMode === 'checking') {
    return 'loading';
  }
  if (portfolioMode !== 'ready') {
    return undefined;
  }
  if (summary.isPending) {
    return 'loading';
  }
  if (summary.hasData) {
    return 'ready';
  }
  return summary.error instanceof PredictError &&
    summary.error.code === PredictErrorCode.GEO_BLOCKED
    ? 'geo_blocked'
    : 'error';
};
