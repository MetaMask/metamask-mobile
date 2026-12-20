import { useCallback, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  getKalshiAccountReadiness,
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  selectKalshiOnboardingStatusOwner,
  useKalshiOnboardingState,
} from '../accountReadiness';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { getPredictCluster } from '../config/predictClusterUrls';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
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
  const config = useSelector(selectPredictConfig);
  const signedIn = useSelector(selectIsSignedIn);
  const unlocked = useSelector(selectIsUnlocked);
  const { step, onboardingState, recordedState, read } =
    useKalshiOnboardingState();
  const kycState = step ? onboardingState : recordedState;
  const readiness = getKalshiAccountReadiness(kycState);
  const canCheck = Boolean(
    venueId === KALSHI_VENUE_ID &&
      owner &&
      signedIn &&
      unlocked &&
      resolveVenueAuthProfile(config),
  );
  const needsCheck = canCheck && readiness === 'unknown' && read !== 'reading';
  const cluster = getPredictCluster();
  // One slot per environment. A new primary keyring replaces the previous
  // hint even after a reset has already cleared the entire query client.
  const key = `predict.kalshi.account.${cluster}`;
  const sameOwner = usePortfolioOwner(`${key}.${owner}`, canCheck);
  const check = useQuery<KalshiOnboardingState>({
    queryKey: [
      'predict.kalshi.account',
      cluster,
      needsCheck ? owner : null,
      step?.id,
    ],
    queryFn: async ({ signal }) => readKalshiAccount(signal),
    enabled: needsCheck,
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
    // Authenticated reads wait for unlock through `canCheck`, including focus
    // events published before React commits a lock.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const inconsistent = check.data === 'inconsistent';
  const checkedState = inconsistent ? undefined : check.data;
  useEffect(() => {
    if (!needsCheck || !owner) return;
    if (checkedState !== undefined) {
      recordKalshiOnboardingStatus(owner, checkedState);
    } else if (check.isError || inconsistent) {
      recordKalshiOnboardingRead(owner, 'failed');
    }
  }, [check.isError, inconsistent, checkedState, needsCheck, owner]);

  const confirmed =
    readiness === 'unknown'
      ? checkedState === undefined
        ? undefined
        : checkedState === 'active'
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
    (read === 'reading' || check.isFetching || check.isPaused);
  const refreshAccount = needsCheck ? check.refetch : undefined;
  const recheckRefusal = useCallback(() => {
    if (!canCheck) return;
    // Only an explicit account refusal contradicts a previous activation.
    // Dropping it enables the shared lookup for every mounted observer.
    if (readiness === 'ready') recordKalshiOnboardingStatus(owner, undefined);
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
