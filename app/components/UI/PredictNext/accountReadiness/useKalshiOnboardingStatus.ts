import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useSelector } from 'react-redux';

import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import type { RootState } from '../../../../reducers';
import type { NetworkTier } from '../../../../util/deviceCapability/types';
import type { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import type {
  KalshiOnboardingState,
  KalshiOnboardingStatus,
} from '../contracts/v1/onboarding';
import type { PredictVenueId } from '../types';
import {
  getKalshiOnboardingStatusSnapshot,
  getRecordedKalshiOnboardingStatus,
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  selectCanReadKalshiOnboarding,
  selectKalshiKycVendor,
  selectKalshiOnboardingStatusOwner,
  type KalshiOnboardingStatusOwner,
} from './accountReadiness';
import { activationStatusPollDelayMs } from './activationStatusPollDelay';
import { createKalshiOnboardingClient } from './createKalshiOnboardingClient';

type KalshiOnboardingStatusClient = Pick<KalshiOnboardingClient, 'getStatus'>;

/**
 * `unavailable`: Kalshi will not onboard this account as it stands
 * (`unsupported`, `cancelled`), so reading again cannot change the answer.
 * `other`: onboarding is still on its way (`kyc_pending`, `kyc_review`, ...).
 */
export type KalshiActivationStatus =
  | 'idle'
  | 'loading'
  | 'approved'
  | 'active'
  | 'unavailable'
  | 'other'
  | 'error';

/** How long one status read may take before it is aborted as a failure. */
export const ACTIVATION_STATUS_READ_TIMEOUT_MS = 20_000;

const toActivationStatus = (
  state: KalshiOnboardingState,
): KalshiActivationStatus => {
  switch (state) {
    case 'approved':
    case 'active':
      return state;
    case 'unsupported':
    case 'cancelled':
      return 'unavailable';
    default:
      return 'other';
  }
};

const isUnsettled = (status: KalshiActivationStatus | undefined): boolean =>
  status === 'other' || status === 'error';

/**
 * Reads the status, aborting the request after `timeoutMs` or when
 * `controller` aborts. The returned promise settles then even if the client
 * is stuck before its request starts (token or signing).
 */
export const readStatusWithDeadline = async (
  client: KalshiOnboardingStatusClient,
  controller: AbortController,
  timeoutMs: number,
): Promise<KalshiOnboardingStatus> => {
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise((resolve, reject) => {
      onAbort = (): void => {
        const aborted = new Error('The status read was aborted.');
        aborted.name = 'AbortError';
        reject(aborted);
      };
      signal.addEventListener('abort', onAbort);
      client.getStatus({ signal }).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    if (onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
};

/** What asked for a read: Home gaining focus (or another direct call), or
 * the poll while Home stays on screen. */
export type KalshiActivationReadSource = 'focus' | 'poll';

/** Consecutive failed poll reads before the poll stops until the next focus. */
export const MAX_ACTIVATION_POLL_FAILURES = 5;
/** How long one focused visit polls before it stops until the next focus. */
export const MAX_ACTIVATION_POLL_DURATION_MS = 10 * 60_000;

interface UseKalshiActivationStatusOptions {
  client?: KalshiOnboardingStatusClient;
  enabled: boolean;
  /** Whose onboarding is read: the primary keyring's id. */
  owner: KalshiOnboardingStatusOwner;
  /** Lets the status be read again on the decision pace while it is not
   * settled yet (`other`, `error`), Home is focused, the app is active and
   * there is a connection. `approved`, `active` and `unavailable` end it. */
  pollEnabled?: boolean;
  networkTier?: NetworkTier | null;
}

interface StatusRead {
  status: KalshiActivationStatus;
  source: KalshiActivationReadSource | null;
}

type RefreshActivationStatus = (
  source?: KalshiActivationReadSource,
) => Promise<KalshiActivationStatus | undefined>;

export interface KalshiOnboardingStatusRead extends StatusRead {
  refresh: RefreshActivationStatus;
  /** Applies an activation confirmed by the flow without another read. */
  confirmActive: () => void;
}

interface OwnedStatus extends StatusRead {
  owner: KalshiOnboardingStatusOwner;
}

interface PollVisit {
  startedAt?: number;
  reads: number;
  failures: number;
  immediate: boolean;
}

const IDLE: StatusRead = { status: 'idle', source: null };
const lastActionableStatus = (
  owner: KalshiOnboardingStatusOwner,
): 'approved' | 'active' | undefined => {
  const state = getRecordedKalshiOnboardingStatus(owner);
  return state === 'approved' || state === 'active' ? state : undefined;
};

const initialRead = (
  owner: KalshiOnboardingStatusOwner,
  enabled: boolean,
): OwnedStatus => ({
  ...IDLE,
  owner,
  status: (enabled ? lastActionableStatus(owner) : undefined) ?? 'idle',
});

const newPollVisit = (): PollVisit => ({
  reads: 0,
  failures: 0,
  immediate: false,
});

/**
 * Reads the Kalshi onboarding status whenever Home gains focus and, while
 * `pollEnabled`, again on a backoff while Home stays focused. `approved`
 * means the wallet can be registered; `active` means it already is.
 * Home owns this read and records each answer and phase for Account Readiness
 * under `owner`. A transient failure keeps the last actionable answer.
 */
export const useKalshiActivationStatus = ({
  client,
  enabled,
  owner,
  pollEnabled = false,
  networkTier = null,
}: UseKalshiActivationStatusOptions): KalshiOnboardingStatusRead => {
  const canRead = enabled && client !== undefined && owner !== undefined;
  const [ownedRead, setRead] = useState(() => initialRead(owner, canRead));
  const read =
    canRead && ownedRead.owner === owner
      ? ownedRead
      : initialRead(owner, canRead);
  const request = useRef(0);
  const inFlight = useRef<{
    id: number;
    result: Promise<KalshiActivationStatus | undefined>;
  }>(undefined);
  const visit = useRef(newPollVisit());
  /** Aborts the read the current focus owns. */
  const abortRead = useRef<AbortController>(undefined);
  const networkTierRef = useRef(networkTier);
  networkTierRef.current = networkTier;

  const refresh = useCallback(
    async (
      source: KalshiActivationReadSource = 'focus',
    ): Promise<KalshiActivationStatus | undefined> => {
      const id = request.current;
      if (!canRead) {
        recordKalshiOnboardingRead(owner, 'unavailable');
        setRead(initialRead(owner, false));
        return undefined;
      }
      while (inFlight.current) {
        const pending = inFlight.current;
        if (pending.id === id) {
          return pending.result;
        }
        // Let the previous focus's aborted read settle before starting a
        // fresh reading. This does not wait on the underlying client.
        await pending.result;
        if (request.current !== id) {
          return undefined;
        }
      }
      // Keep a settled status while a refresh is in flight. Dropping
      // `approved` to `loading` unmounts the card (and the activation hook),
      // cancelling an in-flight activation and losing its pinned idempotency
      // key; dropping `other` would restart the poll on every read.
      recordKalshiOnboardingRead(owner, 'reading');
      setRead((previous) => {
        const current =
          previous.owner === owner ? previous : initialRead(owner, true);
        const status =
          current.status === 'idle'
            ? (lastActionableStatus(owner) ?? 'loading')
            : current.status;
        return { ...current, status };
      });

      const budget = visit.current;
      const controller = new AbortController();
      abortRead.current = controller;
      const timeoutMs =
        networkTierRef.current === 'SLOW_CELLULAR'
          ? ACTIVATION_STATUS_READ_TIMEOUT_MS * 2
          : ACTIVATION_STATUS_READ_TIMEOUT_MS;
      const result = (async (): Promise<KalshiActivationStatus | undefined> => {
        let response: KalshiOnboardingStatus;
        try {
          response = await readStatusWithDeadline(
            client,
            controller,
            timeoutMs,
          );
        } catch {
          if (request.current !== id) {
            return undefined;
          }
          recordKalshiOnboardingRead(owner, 'failed');
          const previousAnswer = lastActionableStatus(owner);
          if (source === 'poll') {
            budget.reads += 1;
            budget.failures += 1;
          }
          setRead((current) => ({
            owner,
            status: previousAnswer ?? 'error',
            source:
              previousAnswer && current.owner === owner
                ? current.source
                : source,
          }));
          return 'error';
        }
        if (request.current !== id) {
          return undefined;
        }
        recordKalshiOnboardingStatus(owner, response.state);
        const status = toActivationStatus(response.state);
        if (source === 'poll') {
          budget.reads += 1;
          budget.failures = 0;
        }
        setRead({ owner, status, source });
        return status;
      })();
      inFlight.current = { id, result };
      try {
        return await result;
      } finally {
        inFlight.current = undefined;
        if (abortRead.current === controller) {
          abortRead.current = undefined;
        }
      }
    },
    [canRead, client, owner],
  );

  const confirmActive = useCallback(() => {
    if (!canRead) return;
    request.current += 1;
    abortRead.current?.abort();
    recordKalshiOnboardingStatus(owner, 'active');
    setRead({ owner, status: 'active', source: null });
  }, [canRead, owner]);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => undefined);
      return (): void => {
        visit.current = newPollVisit();
        request.current += 1;
        // Leaving Home drops the read, so the next focus starts a fresh one
        // instead of waiting on a request that may never answer.
        abortRead.current?.abort();
        const snapshot = getKalshiOnboardingStatusSnapshot();
        if (
          canRead &&
          snapshot.owner === owner &&
          snapshot.read === 'reading'
        ) {
          recordKalshiOnboardingRead(owner, 'idle');
        }
      };
    }, [canRead, owner, refresh]),
  );

  const isFocused = useIsFocused();
  const previouslyPollEnabled = useRef(pollEnabled);
  const needsStatus = isUnsettled(read.status);

  useEffect(() => {
    const justEnabled = pollEnabled && !previouslyPollEnabled.current;
    previouslyPollEnabled.current = pollEnabled;
    if (!isFocused) {
      return undefined;
    }

    const budget = visit.current;
    if (!pollEnabled) {
      budget.immediate = false;
    } else if (justEnabled) {
      // The KYC controller decided while Home was focused. Read now if we
      // still need the onboarding status and the app can reach the API.
      budget.immediate = true;
    }
    if (!pollEnabled || !canRead || !needsStatus) {
      return undefined;
    }

    let cancelled = false;
    let active = AppState.currentState === 'active';
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Keep the budget across network and AppState changes, until Home blurs.
    const canPoll = (): boolean =>
      !cancelled &&
      visit.current === budget &&
      active &&
      networkTier !== 'NONE' &&
      budget.failures < MAX_ACTIVATION_POLL_FAILURES &&
      (budget.startedAt === undefined ||
        Date.now() - budget.startedAt < MAX_ACTIVATION_POLL_DURATION_MS);

    const schedule = (): void => {
      clearTimeout(timer);
      if (!canPoll()) {
        return;
      }
      const afterRead = (status: KalshiActivationStatus | undefined): void => {
        // `undefined`: a read the current focus no longer owns.
        if (status === undefined || isUnsettled(status)) {
          schedule();
        }
      };
      if (inFlight.current) {
        // A focus or poll read is already running. Don't race it or
        // attribute its result to a second poll.
        inFlight.current.result.then(afterRead, schedule);
        return;
      }
      budget.startedAt ??= Date.now();
      const poll = (): void => {
        if (!canPoll()) {
          return;
        }
        if (inFlight.current) {
          schedule();
          return;
        }
        budget.immediate = false;
        refresh('poll').then(afterRead, schedule);
      };
      if (budget.immediate) {
        poll();
      } else {
        timer = setTimeout(
          poll,
          activationStatusPollDelayMs(budget.reads, networkTier),
        );
      }
    };

    const subscription = AppState.addEventListener('change', (state) => {
      const wasActive = active;
      active = state === 'active';
      if (!active) {
        clearTimeout(timer);
      } else if (!wasActive) {
        budget.immediate ||= !inFlight.current;
        schedule();
      }
    });
    schedule();
    return (): void => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [canRead, isFocused, needsStatus, networkTier, pollEnabled, refresh]);

  return { status: read.status, source: read.source, refresh, confirmActive };
};

/**
 * Owns the Kalshi onboarding status read on focus and after KYC approval. It
 * needs only the user's auth, not a payout wallet, so Account Readiness can
 * tell an approved KYC decision apart before the activation card can show.
 *
 * @param venueId - The Venue being shown. Only Kalshi reads.
 * @returns The status read, for Account Readiness and the activation card.
 */
export const useKalshiOnboardingStatus = (
  venueId: PredictVenueId,
): KalshiOnboardingStatusRead => {
  const canReadOnboarding = useSelector(selectCanReadKalshiOnboarding);
  const enabled = venueId === KALSHI_VENUE_ID && canReadOnboarding;
  const owner = useSelector(selectKalshiOnboardingStatusOwner);
  const kycStatus = useSelector(
    (state: RootState) => selectKalshiKycVendor(state)?.status,
  );
  const networkTier = useNetworkTier();
  const client = useMemo(
    () => (enabled ? createKalshiOnboardingClient() : undefined),
    [enabled],
  );
  return useKalshiActivationStatus({
    client,
    enabled,
    owner,
    pollEnabled: kycStatus === 'approved',
    networkTier,
  });
};
