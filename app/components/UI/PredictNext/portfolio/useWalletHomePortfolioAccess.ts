import { useCallback, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  getKalshiAccountReadiness,
  recordKalshiOnboardingStatus,
  selectKalshiOnboardingStatusOwner,
  useKalshiOnboardingState,
} from '../accountReadiness';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { getPredictCluster } from '../config/predictClusterUrls';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import { portfolioQueryFamilies } from '../queries/portfolioQueries';
import { selectPredictConfig } from '../selectors/predictConfig';
import type { PredictVenueId } from '../types';
import { readKalshiAccount } from '../walletActivation/readKalshiAccount';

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
      for (const queryKey of portfolioQueryFamilies(KALSHI_VENUE_ID)) {
        // resetQueries would also refetch observers still detaching from the
        // previous wallet, before the new wallet has passed the check.
        client
          .getQueryCache()
          .findAll({ queryKey })
          .forEach((query) => query.reset());
      }
      StorageWrapper.removeItem(current).catch(() => undefined);
    }
    client.setQueryData(ownerKey, key);
  }, [active, client, key]);
  return previous === undefined || previous === key;
};

/** The balance and positions observers share one bounded lookup. Never use
 * this hint to authorize trading. The activation flow owns that decision. */
export const useWalletHomePortfolioAccess = (venueId?: PredictVenueId) => {
  const owner = useSelector(selectKalshiOnboardingStatusOwner);
  const config = useSelector(selectPredictConfig);
  const signedIn = useSelector(selectIsSignedIn);
  const unlocked = useSelector(selectIsUnlocked);
  const { step, onboardingState, recordedState, read } =
    useKalshiOnboardingState();
  const readiness = getKalshiAccountReadiness(
    step ? onboardingState : recordedState,
  );
  const canCheck = Boolean(
    venueId === KALSHI_VENUE_ID &&
      owner &&
      signedIn &&
      unlocked &&
      resolveVenueAuthProfile(config),
  );
  const needsCheck = canCheck && readiness === 'unknown' && read !== 'reading';
  const cluster = getPredictCluster();
  const key = `predict.kalshi.account.${cluster}.${owner}`;
  const sameOwner = usePortfolioOwner(key, canCheck);
  const check = useQuery({
    queryKey: [
      'predict.kalshi.account',
      cluster,
      needsCheck ? owner : null,
      step?.id,
    ],
    queryFn: ({ signal }) => readKalshiAccount(signal),
    enabled: needsCheck,
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  });

  const confirmed =
    readiness === 'unknown' ? check.data : readiness === 'ready';
  useEffect(() => {
    if (
      canCheck &&
      confirmed !== undefined &&
      StorageWrapper.getItemSync(key) !== String(confirmed)
    ) {
      StorageWrapper.setItem(key, String(confirmed)).catch(() => undefined);
    }
  }, [canCheck, confirmed, key]);

  const hint =
    canCheck && confirmed === undefined
      ? StorageWrapper.getItemSync(key)
      : null;
  const enabled = canCheck && sameOwner && (confirmed ?? hint === 'true');
  const checking =
    canCheck &&
    confirmed === undefined &&
    hint !== 'false' &&
    (read === 'reading' || check.isFetching || check.isPaused);
  const refreshAccount = needsCheck ? check.refetch : undefined;
  const recheckRefusal = useCallback(() => {
    // Only an explicit account refusal contradicts a previous activation.
    // Dropping it enables the shared lookup for every mounted observer.
    if (readiness === 'ready') {
      recordKalshiOnboardingStatus(owner, undefined);
    } else {
      refreshAccount?.({ cancelRefetch: false }).catch(() => undefined);
    }
  }, [owner, readiness, refreshAccount]);
  return { enabled, checking, refreshAccount, recheckRefusal };
};
