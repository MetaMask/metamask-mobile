import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { useNetworkLatency } from '../../../../hooks/useNetworkLatency';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import type {
  LatencyBucket,
  NetworkTier,
} from '../../../../util/deviceCapability/types';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import { selectProfileControllerProfile } from '../../../../selectors/profileController';
import {
  selectCampaignParticipantStatuses,
  selectPendingMasSeriesOptIn,
} from '../../../../reducers/rewards/selectors';
import {
  clearPendingMasSeriesOptIn,
  setCampaignParticipantStatus,
  setPendingMasSeriesOptIn,
} from '../../../../reducers/rewards';
import { useMoneyAccountSweepstakesSeries } from './useMoneyAccountSweepstakesSeries';
import { useMoneyAccountSweepstakesBinding } from './useMoneyAccountSweepstakesBinding';
import { getCampaignStatus } from '../components/Campaigns/CampaignTile.utils';
import type {
  CampaignDto,
  CampaignOptInRefusal,
} from '../../../../core/Engine/controllers/rewards-controller/types';

export interface MoneyAccountSweepstakesOptInResult {
  success: boolean;
  reason?: 'binding-conflict' | 'refused';
  /** Why the API refused the active campaign's opt-in, when `reason` is `refused`. */
  refusal?: CampaignOptInRefusal;
}

export interface UseMoneyAccountSweepstakesOptInResult {
  ensureOptedIn: () => Promise<MoneyAccountSweepstakesOptInResult>;
  isOptingIn: boolean;
}

/**
 * Bound for the quiet sweepstakes retry. The idle callback runs on the next
 * idle turn, or when this timeout elapses.
 */
export const SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS = 1000;

interface IdleCallbackHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/**
 * Whether a quiet sweepstakes opt-in retry may start.
 *
 * Offline and slow-cellular transports skip the retry so it does not spend
 * radio. Slow measured latency skips it so retries do not pile onto a hung
 * connection. An unknown transport or unknown latency keeps the retry.
 *
 * @param networkTier - Current transport tier. `null` is unknown.
 * @param latency - Measured latency bucket.
 * @returns True when the background retry may run.
 */
export function isOptionalRewardsRetryAllowed(
  networkTier: NetworkTier | null,
  latency: LatencyBucket,
): boolean {
  if (networkTier === 'NONE' || networkTier === 'SLOW_CELLULAR') {
    return false;
  }
  if (latency === 'SLOW') {
    return false;
  }
  return true;
}

/**
 * Schedules optional retry work off the paint path. An idle callback may run
 * it early. The timer is the bound when that callback has not run. Cancelling
 * drops a callback that has not run yet.
 *
 * @param task - Work to run once the thread is idle, or after `timeoutMs`.
 * @param timeoutMs - Bound for the idle wait and for the timer.
 * @returns A function that cancels the pending callback.
 */
function scheduleBoundedIdleTask(
  task: () => void,
  timeoutMs: number,
): () => void {
  const idleHost = globalThis as typeof globalThis & IdleCallbackHost;
  let ran = false;
  let idleId: number | undefined;

  const run = () => {
    if (ran) {
      return;
    }
    ran = true;
    if (idleId !== undefined) {
      idleHost.cancelIdleCallback?.(idleId);
    }
    task();
  };

  const timeoutId = setTimeout(run, timeoutMs);
  if (typeof idleHost.requestIdleCallback === 'function') {
    idleId = idleHost.requestIdleCallback(
      () => {
        clearTimeout(timeoutId);
        run();
      },
      { timeout: timeoutMs },
    );
  }

  return () => {
    ran = true;
    clearTimeout(timeoutId);
    if (idleId !== undefined) {
      idleHost.cancelIdleCallback?.(idleId);
    }
  };
}

function isEligibleSeriesCampaign(campaign: CampaignDto): boolean {
  const status = getCampaignStatus(campaign);
  return status === 'active' || status === 'upcoming';
}

/**
 * Opt the user into every non-ended Money Account Sweepstakes campaign they
 * have not yet opted into (active first, then upcoming) via a single batched
 * controller call. Partial failures do not abort the batch; success means the
 * active week is opted in. Remaining gaps set a Redux pending flag for
 * dashboard-focus resume.
 *
 * Binding is asserted first: a 409 conflict blocks opt-in. Missing Money
 * Account address is non-fatal (binding is re-asserted later).
 */
export function useMoneyAccountSweepstakesOptIn(): UseMoneyAccountSweepstakesOptInResult {
  const dispatch = useDispatch();
  const series = useMoneyAccountSweepstakesSeries();
  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const statuses = useSelector(selectCampaignParticipantStatuses);
  const { ensureBound } = useMoneyAccountSweepstakesBinding();
  const [isOptingIn, setIsOptingIn] = useState(false);

  const optedInByCampaignId = useMemo(() => {
    const map: Record<string, boolean> = {};
    if (!subscriptionId) {
      return map;
    }
    for (const campaign of series.campaigns) {
      const key = `${subscriptionId}:${campaign.id}`;
      map[campaign.id] = statuses[key]?.optedIn === true;
    }
    return map;
  }, [series.campaigns, subscriptionId, statuses]);

  const updatePendingFlag = useCallback(
    (resolvedOptedIn: Record<string, boolean>) => {
      if (!subscriptionId) {
        return;
      }
      const hasPendingEligible = series.campaigns.some(
        (campaign) =>
          isEligibleSeriesCampaign(campaign) && !resolvedOptedIn[campaign.id],
      );
      if (hasPendingEligible) {
        dispatch(
          setPendingMasSeriesOptIn({
            needsRetry: true,
            subscriptionId,
          }),
        );
      } else {
        dispatch(clearPendingMasSeriesOptIn());
      }
    },
    [dispatch, series.campaigns, subscriptionId],
  );

  const isActiveOptedIn = useCallback(
    (resolvedOptedIn: Record<string, boolean>): boolean => {
      const activeId = series.activeCampaign?.id;
      if (!activeId) {
        return true;
      }
      return resolvedOptedIn[activeId] === true;
    },
    [series.activeCampaign],
  );

  const profileUsername =
    useSelector(selectProfileControllerProfile)?.username?.trim() || undefined;

  const ensureOptedIn =
    useCallback(async (): Promise<MoneyAccountSweepstakesOptInResult> => {
      if (!subscriptionId) {
        return { success: false };
      }

      const bindingResult = await ensureBound();
      if (bindingResult === 'conflict') {
        return { success: false, reason: 'binding-conflict' };
      }

      const targets = series.campaigns
        .filter(isEligibleSeriesCampaign)
        .filter((campaign) => !optedInByCampaignId[campaign.id])
        .sort((a, b) => {
          const aActive = getCampaignStatus(a) === 'active' ? 0 : 1;
          const bActive = getCampaignStatus(b) === 'active' ? 0 : 1;
          if (aActive !== bActive) {
            return aActive - bActive;
          }
          return (
            new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
          );
        });

      if (targets.length === 0) {
        updatePendingFlag(optedInByCampaignId);
        return { success: isActiveOptedIn(optedInByCampaignId) };
      }

      setIsOptingIn(true);
      try {
        const results = profileUsername
          ? await Engine.controllerMessenger.call(
              'RewardsController:optInToCampaigns',
              targets.map((campaign) => campaign.id),
              subscriptionId,
              profileUsername,
            )
          : await Engine.controllerMessenger.call(
              'RewardsController:optInToCampaigns',
              targets.map((campaign) => campaign.id),
              subscriptionId,
            );

        const resolvedOptedIn: Record<string, boolean> = {
          ...optedInByCampaignId,
        };
        for (const campaign of targets) {
          const result = results[campaign.id];
          if (result) {
            // Only the participant status goes to the store; a refusal is not
            // serialisable state.
            dispatch(
              setCampaignParticipantStatus({
                subscriptionId,
                campaignId: campaign.id,
                status: {
                  optedIn: result.optedIn,
                  participantCount: result.participantCount,
                },
              }),
            );
            resolvedOptedIn[campaign.id] = result.optedIn === true;
          } else {
            resolvedOptedIn[campaign.id] = false;
          }
        }

        updatePendingFlag(resolvedOptedIn);
        const success = isActiveOptedIn(resolvedOptedIn);
        const activeId = series.activeCampaign?.id;
        const refusal = activeId ? results[activeId]?.refusal : undefined;
        if (!success && refusal) {
          return { success, reason: 'refused', refusal };
        }
        return { success };
      } catch {
        updatePendingFlag(optedInByCampaignId);
        return { success: isActiveOptedIn(optedInByCampaignId) };
      } finally {
        setIsOptingIn(false);
      }
    }, [
      series.campaigns,
      series.activeCampaign,
      optedInByCampaignId,
      subscriptionId,
      profileUsername,
      dispatch,
      ensureBound,
      updatePendingFlag,
      isActiveOptedIn,
    ]);

  return {
    ensureOptedIn,
    isOptingIn,
  };
}

/**
 * Quietly resume incomplete Money Account Sweepstakes series opt-in when the
 * Rewards dashboard gains focus. One attempt per focus entry; targets are
 * re-derived inside ensureOptedIn from participation status.
 */
export function useResumePendingMasSeriesOptIn(): void {
  const pending = useSelector(selectPendingMasSeriesOptIn);
  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const networkTier = useNetworkTier();
  const latency = useNetworkLatency();
  const navigation = useNavigation();
  const { ensureOptedIn } = useMoneyAccountSweepstakesOptIn();
  const ensureOptedInRef = useRef(ensureOptedIn);
  ensureOptedInRef.current = ensureOptedIn;
  const retryAllowed = isOptionalRewardsRetryAllowed(networkTier, latency);
  const retryAllowedRef = useRef(retryAllowed);
  retryAllowedRef.current = retryAllowed;
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;
  const attemptedThisFocus = useRef(false);
  const pendingRetrySubscriptionId =
    pending.needsRetry && pending.subscriptionId === subscriptionId
      ? subscriptionId
      : null;
  const pendingRetrySubscriptionIdRef = useRef(pendingRetrySubscriptionId);
  pendingRetrySubscriptionIdRef.current = pendingRetrySubscriptionId;

  // Pending eligibility can change while focused, but the retry budget belongs
  // to the navigation visit rather than the current pending state.
  useFocusEffect(
    useCallback(() => {
      attemptedThisFocus.current = false;
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (
        attemptedThisFocus.current ||
        !pendingRetrySubscriptionId ||
        !retryAllowed
      ) {
        return undefined;
      }

      const cancelIdle = scheduleBoundedIdleTask(() => {
        if (
          attemptedThisFocus.current ||
          pendingRetrySubscriptionIdRef.current !==
            pendingRetrySubscriptionId ||
          !retryAllowedRef.current ||
          !navigationRef.current.isFocused()
        ) {
          return;
        }
        attemptedThisFocus.current = true;
        ensureOptedInRef.current().catch(() => {
          // Quiet resume — failures remain pending for a later focus.
        });
      }, SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS);

      return () => {
        cancelIdle();
      };
    }, [pendingRetrySubscriptionId, retryAllowed]),
  );
}

export default useMoneyAccountSweepstakesOptIn;
