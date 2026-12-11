import React from 'react';
import type { PredictAccountReadinessCheck } from '../../../accountReadiness';
import type { PredictPortfolioSummary, PredictVenueId } from '../../../types';
import { AccountStatusUnavailable } from './AccountStatusUnavailable';
import {
  BalanceSummary,
  BalanceUnavailableInRegion,
  SummarySkeleton,
} from './BalanceSummary';
import type { HomePortfolioMode } from './homePortfolioMode';
import type { OpenPositionCountState } from './useOpenPositionCount';

interface HomeBalanceSlotProps {
  venueId: PredictVenueId;
  isBlocked: boolean;
  portfolioMode: HomePortfolioMode;
  accountCheck: PredictAccountReadinessCheck;
  isOffline: boolean;
  summary?: PredictPortfolioSummary;
  isSummaryLoading: boolean;
  summaryError: Error | null;
  onRetryBalance: () => void;
  onRefreshAccountStatus: () => void;
  openPositions: OpenPositionCountState;
  depositStatus: React.ReactNode;
}

/**
 * What sits above Home's banner: the regional block, else the balance for a
 * ready account, a skeleton while readiness is checked, or the account
 * status that could not be read. An account that is not set up shows
 * nothing here; the onboarding banner speaks for it.
 */
export const HomeBalanceSlot = ({
  venueId,
  isBlocked,
  portfolioMode,
  accountCheck,
  isOffline,
  summary,
  isSummaryLoading,
  summaryError,
  onRetryBalance,
  onRefreshAccountStatus,
  openPositions,
  depositStatus,
}: HomeBalanceSlotProps) => {
  if (isBlocked) {
    return <BalanceUnavailableInRegion venueId={venueId} />;
  }
  switch (portfolioMode) {
    case 'ready':
      return (
        <BalanceSummary
          venueId={venueId}
          summary={summary}
          isLoading={isSummaryLoading}
          error={summaryError}
          onRetry={onRetryBalance}
          openPositions={openPositions}
          depositStatus={depositStatus}
        />
      );
    case 'checking':
      return <SummarySkeleton />;
    case 'check_failed': {
      // Asking again only helps after a failed read, and only online.
      const canRetry = accountCheck === 'failed' && !isOffline;
      return (
        <AccountStatusUnavailable
          onRetry={canRetry ? onRefreshAccountStatus : undefined}
        />
      );
    }
    default:
      return null;
  }
};
