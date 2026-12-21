import { useCallback, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  getKalshiAccountReadiness,
  invalidateKalshiOnboardingStatus,
  selectCanReadKalshiOnboarding,
  selectKalshiOnboardingStatusOwner,
  useKalshiOnboardingCheck,
  useKalshiOnboardingState,
} from '../accountReadiness';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { getPredictCluster } from '../config/predictClusterUrls';
import { portfolioQueryFamilies } from '../queries/portfolioQueries';
import type { PredictVenueId } from '../types';

const ownerKey = ['predict.kalshi.portfolioOwner'];

/** The data service keys reads by venue. A reset clears the service and UI
 * caches, but an owner transition must not paint old rows even for one render. */
const usePortfolioOwner = (key: string, active: boolean) => {
  const client = useQueryClient();
  const { data: previous } = useQuery<string>({
    queryKey: ownerKey,
    enabled: false,
    gcTime: Infinity,
  });
  useEffect(() => {
    if (!active) return;
    const current = client.getQueryData<string>(ownerKey);
    if (current === key) return;
    if (current) {
      const cache = client.getQueryCache();
      for (const queryKey of portfolioQueryFamilies(KALSHI_VENUE_ID)) {
        // resetQueries would also refetch observers still detaching from the
        // previous wallet, before the new wallet has passed the check.
        cache.findAll({ queryKey }).forEach((query) => query.reset());
      }
    }
    client.setQueryData(ownerKey, key);
  }, [active, client, key]);
  return previous === undefined || previous === key;
};

/** The balance and positions observers share one bounded lookup. Never use
 * this hint to authorize trading. The activation flow owns that decision. */
export const useWalletHomePortfolioAccess = (venueId?: PredictVenueId) => {
  const owner = useSelector(selectKalshiOnboardingStatusOwner);
  const canReadOnboarding = useSelector(selectCanReadKalshiOnboarding);
  const { step, onboardingState, recordedState, read } =
    useKalshiOnboardingState();
  const kycState = step ? onboardingState : recordedState;
  const readiness = getKalshiAccountReadiness(kycState);
  const canCheck = Boolean(
    venueId === KALSHI_VENUE_ID && owner && canReadOnboarding,
  );
  const needsCheck = canCheck && readiness === 'unknown' && read !== 'reading';
  const cluster = getPredictCluster();
  // One slot per environment. A new primary keyring replaces the previous
  // hint even after a reset has already cleared the entire query client.
  const key = `predict.kalshi.account.${cluster}`;
  const sameOwner = usePortfolioOwner(`${key}.${owner}`, canCheck);
  const check = useKalshiOnboardingCheck({
    enabled: needsCheck,
    owner,
    stepId: step?.id,
  });

  const confirmed =
    readiness === 'unknown'
      ? check.checkedState === undefined
        ? undefined
        : check.checkedState === 'active'
      : readiness === 'ready';
  const saved = canCheck ? StorageWrapper.getItemSync(key) : null;
  const prefix = `${owner}:`;
  const hint = saved?.startsWith(prefix)
    ? saved.slice(prefix.length)
    : undefined;
  useEffect(() => {
    if (!canCheck) return;
    const current = StorageWrapper.getItemSync(key);
    if (confirmed !== undefined) {
      const next = `${prefix}${confirmed}`;
      if (current !== next)
        StorageWrapper.setItem(key, next).catch(() => undefined);
    } else if (current && !current.startsWith(prefix)) {
      StorageWrapper.removeItem(key).catch(() => undefined);
    }
  }, [canCheck, confirmed, key, prefix]);

  const canUseCachedSummary = canCheck && sameOwner;
  const enabled =
    (venueId !== undefined && venueId !== KALSHI_VENUE_ID) ||
    (canCheck && sameOwner && (confirmed ?? hint === 'true'));
  const checking =
    canCheck &&
    confirmed === undefined &&
    hint !== 'false' &&
    (read === 'reading' || check.isChecking);
  const refreshAccount = check.refetch;
  const recheckRefusal = useCallback(() => {
    if (!canCheck) return;
    // Only an explicit account refusal contradicts a previous activation.
    // Dropping it enables the shared lookup for every mounted observer.
    if (readiness === 'ready') invalidateKalshiOnboardingStatus(owner);
    else refreshAccount?.({ cancelRefetch: false }).catch(() => undefined);
  }, [canCheck, owner, readiness, refreshAccount]);
  return {
    enabled,
    checking,
    canUseCachedSummary,
    refreshAccount,
    recheckRefusal,
  };
};
