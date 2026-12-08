import type { ProfileMetricsSyncResult } from '@metamask/profile-metrics-controller';
import { captureException } from '@sentry/react-native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import Engine from '../../../../core/Engine';
import { verifiedAccountsQueryKey } from '../hooks/verifiedAccountsQueries';
import {
  ACCOUNT_VERIFICATION_TIMEOUT_MS,
  failedSummary,
  summarizeSyncResult,
  type AccountVerificationFailureReason,
  type AccountVerificationStatus,
  type AccountVerificationSummary,
} from './accountVerification';

/** Query key root, so one call refreshes every profile. */
const VERIFIED_ACCOUNTS_QUERY_ROOT = [verifiedAccountsQueryKey(undefined)[0]];

/**
 * Cancels any in-flight pre-sync read (TanStack Query won't cancel an initial
 * fetch with no data yet on `invalidateQueries`) and starts a fresh post-sync
 * fetch.
 */
const refreshVerifiedAccounts = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient
    .cancelQueries({ queryKey: VERIFIED_ACCOUNTS_QUERY_ROOT })
    .catch(() => undefined);
  await queryClient
    .invalidateQueries({ queryKey: VERIFIED_ACCOUNTS_QUERY_ROOT })
    .catch(() => undefined);
};

export interface AccountVerificationSettled extends AccountVerificationSummary {
  status: Exclude<AccountVerificationStatus, 'idle' | 'running'>;
  durationMs: number;
}

interface UseAccountVerificationOptions {
  /** Whether the controller already has a sync in flight (e.g. from an earlier visit). */
  isBackgroundSyncing?: boolean;
  /** A run began. `isRetry` after an earlier run that did not succeed. */
  onStarted?: (details: { isRetry: boolean }) => void;
  /** A run finished or timed out. Once per run. */
  onSettled?: (details: AccountVerificationSettled) => void;
}

export interface UseAccountVerificationResult {
  status: AccountVerificationStatus;
  failureReason: AccountVerificationFailureReason | undefined;
  /** Starts verification. */
  start: () => void;
  retry: () => void;
}

/**
 * Verifies the wallet's accounts with `ProfileMetricsController:syncNow`. Owns
 * the status, timeout, retry, Sentry report and the verified accounts refresh.
 * A run that finishes after its timeout still updates the status, without
 * reporting again.
 *
 * @param options - Callbacks for the screen's funnel events.
 * @returns The status and controls.
 */
export const useAccountVerification = ({
  isBackgroundSyncing = false,
  onStarted,
  onSettled,
}: UseAccountVerificationOptions = {}): UseAccountVerificationResult => {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{
    status: AccountVerificationStatus;
    failureReason: AccountVerificationFailureReason | undefined;
  }>({ status: 'idle', failureReason: undefined });
  const attemptRef = useRef(0);
  const inFlightSyncRef = useRef<Promise<ProfileMetricsSyncResult> | null>(
    null,
  );
  const timedOutAttemptRef = useRef<number | null>(null);
  const hasFailedRef = useRef(false);
  const isMountedRef = useRef(true);
  const wasBackgroundSyncingRef = useRef(isBackgroundSyncing);
  const callbacksRef = useRef({ onStarted, onSettled });
  callbacksRef.current = { onStarted, onSettled };

  useEffect(() => {
    const wasSyncing = wasBackgroundSyncingRef.current;
    wasBackgroundSyncingRef.current = isBackgroundSyncing;
    if (wasSyncing && !isBackgroundSyncing && state.status === 'idle') {
      refreshVerifiedAccounts(queryClient).catch(() => undefined);
    }
  }, [isBackgroundSyncing, queryClient, state.status]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // Drop a run still in flight.
      attemptRef.current += 1;
    };
  }, []);

  const finish = useCallback(
    (
      attempt: number,
      startedAt: number,
      summary: AccountVerificationSummary,
      status: AccountVerificationSettled['status'],
      error?: unknown,
    ) => {
      // A retry replaced this run.
      if (attempt !== attemptRef.current) {
        return;
      }
      const isLate = timedOutAttemptRef.current === attempt;
      if (status === 'timed_out') {
        timedOutAttemptRef.current = attempt;
      }
      if (isMountedRef.current) {
        setState({ status, failureReason: summary.failureReason });
      }
      if (isLate) {
        return;
      }
      hasFailedRef.current = status !== 'succeeded';
      if (status !== 'succeeded') {
        const [failure] = summary.failures;
        captureException(
          error instanceof Error
            ? error
            : new Error('Social onboarding account verification failed'),
          {
            level: 'warning',
            tags: {
              feature: 'social',
              surface: 'profile_onboarding',
              operation: 'verify_accounts',
              verification_status: status,
              error_category: summary.failureReason ?? 'unknown',
              ...(failure && {
                stage: failure.stage,
                namespace: failure.namespace,
                ...(failure.httpStatus !== undefined && {
                  http_status: String(failure.httpStatus),
                }),
              }),
            },
            extra: {
              failures: summary.failures,
              attemptedAccountCount: summary.attemptedAccountCount,
              submittedAccountCount: summary.submittedAccountCount,
            },
          },
        );
      }
      callbacksRef.current.onSettled?.({
        ...summary,
        status,
        durationMs: Date.now() - startedAt,
      });
    },
    [],
  );

  const start = useCallback(() => {
    attemptRef.current += 1;
    const attempt = attemptRef.current;
    const startedAt = Date.now();
    timedOutAttemptRef.current = null;
    setState({ status: 'running', failureReason: undefined });
    callbacksRef.current.onStarted?.({ isRetry: hasFailedRef.current });

    const timer = setTimeout(() => {
      finish(attempt, startedAt, failedSummary('timeout'), 'timed_out');
    }, ACCOUNT_VERIFICATION_TIMEOUT_MS);

    const isReusingInFlight = inFlightSyncRef.current !== null;
    const syncPromise =
      inFlightSyncRef.current ??
      Engine.controllerMessenger.call('ProfileMetricsController:syncNow');
    if (!isReusingInFlight) {
      inFlightSyncRef.current = syncPromise;
    }

    const run = async () => {
      try {
        const result = await syncPromise;
        // Refresh the shared cache even after unmount, and before opening the picker.
        await refreshVerifiedAccounts(queryClient);
        const summary = summarizeSyncResult(result);
        finish(
          attempt,
          startedAt,
          summary,
          summary.isSuccess ? 'succeeded' : 'failed',
        );
      } catch (error) {
        await refreshVerifiedAccounts(queryClient);
        finish(attempt, startedAt, failedSummary('unknown'), 'failed', error);
      } finally {
        if (inFlightSyncRef.current === syncPromise) {
          inFlightSyncRef.current = null;
        }
        clearTimeout(timer);
      }
    };
    run().catch(() => undefined);
  }, [finish, queryClient]);

  const retry = useCallback(() => start(), [start]);

  const status: AccountVerificationStatus =
    state.status === 'idle' && isBackgroundSyncing ? 'running' : state.status;

  return {
    status,
    failureReason: state.failureReason,
    start,
    retry,
  };
};
