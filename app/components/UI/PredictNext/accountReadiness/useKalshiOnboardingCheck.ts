import { useEffect } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { getPredictCluster } from '../config/predictClusterUrls';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import {
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  type KalshiOnboardingStatusOwner,
} from './accountReadiness';
import { createKalshiOnboardingClient } from './createKalshiOnboardingClient';
import {
  ACTIVATION_STATUS_READ_TIMEOUT_MS,
  readStatusWithDeadline,
} from './useKalshiOnboardingStatus';

const readKalshiOnboardingState = async (
  signal: AbortSignal,
): Promise<KalshiOnboardingState> => {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  signal.addEventListener('abort', abort);
  try {
    const { state } = await readStatusWithDeadline(
      createKalshiOnboardingClient(),
      controller,
      ACTIVATION_STATUS_READ_TIMEOUT_MS,
    );
    return state;
  } finally {
    signal.removeEventListener('abort', abort);
  }
};

export interface UseKalshiOnboardingCheckOptions {
  enabled: boolean;
  owner: KalshiOnboardingStatusOwner;
  stepId?: string;
}

export interface KalshiOnboardingCheckResult {
  checkedState: KalshiOnboardingState | undefined;
  isChecking: boolean;
  refetch: UseQueryResult<KalshiOnboardingState>['refetch'] | undefined;
}

/**
 * Bounded one-shot Kalshi onboarding lookup shared across mounted observers
 * outside Predict Home (such as Wallet Home balance and positions rows).
 * Records its answer into Account Readiness without starting focus polling.
 */
export const useKalshiOnboardingCheck = ({
  enabled,
  owner,
  stepId,
}: UseKalshiOnboardingCheckOptions): KalshiOnboardingCheckResult => {
  const cluster = getPredictCluster();
  const check = useQuery<KalshiOnboardingState>({
    queryKey: [
      'predict.kalshi.account',
      cluster,
      enabled ? owner : null,
      stepId,
    ],
    queryFn: async ({ signal }) => readKalshiOnboardingState(signal),
    enabled,
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
    // Authenticated reads wait for unlock through `enabled`, including focus
    // events published before React commits a lock.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const inconsistent = check.data === 'inconsistent';
  const checkedState = inconsistent ? undefined : check.data;

  useEffect(() => {
    if (!enabled || !owner) return;
    if (checkedState !== undefined) {
      recordKalshiOnboardingStatus(owner, checkedState);
    } else if (check.isError || inconsistent) {
      recordKalshiOnboardingRead(owner, 'failed');
    }
  }, [check.isError, checkedState, enabled, inconsistent, owner]);

  return {
    checkedState,
    isChecking: check.isFetching || check.isPaused,
    refetch: enabled ? check.refetch : undefined,
  };
};
