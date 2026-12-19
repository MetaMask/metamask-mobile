import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SUBSCRIPTION_STATUSES,
  SubscriptionControllerErrorMessage,
  type SubscriptionBenefitsResponse,
  type SubscriptionBenefitsState,
} from '@metamask/subscription-controller';
import { useSelector } from 'react-redux';
import {
  PLUS_BENEFIT_PRODUCT_COUNT,
  mapPlusBenefitsToTradeAllowances,
} from '../components/MemberPricingOnTrades/mapPlusBenefitsToTradeAllowances';
import type { TradeAllowanceItem } from '../ProHub.constants';
import { formatSubscriptionPeriodEnd } from '../ProHub.utils';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  selectMoneyAccountPlusSubscription,
  selectSubscriptionBenefits,
} from '../../../../selectors/subscriptionController';
import {
  MembershipBenefitsMode,
  getMembershipBenefitsMode,
  isConfirmedSubscriptionStatus,
} from '../../../../util/subscription/moneyAccountPlusStatus';
import {
  MoneyAccountPlusAccess,
  useMoneyAccountPlusAccessState,
} from '../../../../hooks/useMoneyAccountPlusAccess';

export const BENEFITS_QUERY_KEY = [
  'SubscriptionController:getBenefits',
] as const;

/**
 * Presentation state for the Member pricing on trades section.
 */
export enum MoneyAccountPlusBenefitsStatus {
  Loading = 'loading',
  Ready = 'ready',
  Incomplete = 'incomplete',
  Empty = 'empty',
  /**
   * Provisional membership is stored, but the benefits ledger is not eligible
   * yet. The section explains that pricing starts once membership is confirmed.
   */
  Pending = 'pending',
  /**
   * An active or trialing member whose benefits response says they are not
   * eligible. This is a mismatch, not a load failure.
   */
  Unavailable = 'unavailable',
  Failed = 'failed',
}

export interface MoneyAccountPlusBenefits {
  status: MoneyAccountPlusBenefitsStatus;
  items: TradeAllowanceItem[];
  /** Lifetime waived fees by product, in micro-USD. */
  lifetimeEarnings: {
    swaps: number;
    perps: number;
    predict: number;
  };
  resetsOn: string | undefined;
  retry: () => void;
  /**
   * True when the rows are current-period usage for a paused or unpaid
   * membership. The waiver is off: remaining allowance is not a fee waiver.
   */
  benefitsPaused: boolean;
  /**
   * True while a refresh runs with cached benefits already on screen.
   */
  isRefreshing: boolean;
}

const EMPTY_LIFETIME_EARNINGS: MoneyAccountPlusBenefits['lifetimeEarnings'] = {
  swaps: 0,
  perps: 0,
  predict: 0,
};

const getLifetimeEarnings = (
  products:
    | Pick<SubscriptionBenefitsState, 'swaps' | 'perps' | 'predict'>
    | undefined,
): MoneyAccountPlusBenefits['lifetimeEarnings'] => {
  if (!products) {
    return EMPTY_LIFETIME_EARNINGS;
  }

  return {
    swaps: products.swaps.lifetimeWaivedFeeMicroUsd ?? 0,
    perps: products.perps.lifetimeWaivedFeeMicroUsd ?? 0,
    predict: products.predict.lifetimeWaivedFeeMicroUsd ?? 0,
  };
};

/**
 * Paused and unpaid responses include usage with `eligible: false`. A null
 * billing period means there is no window to show. Remaining allowance is
 * not a waiver; callers key that off `benefitsPaused`.
 */
const toPausedBenefitsSnapshot = (
  response: SubscriptionBenefitsResponse,
): SubscriptionBenefitsState | null => {
  const periodId = response.benefitPeriodId;
  if (!periodId) {
    return null;
  }

  return {
    billingPeriodId: periodId,
    benefitPeriodId: periodId,
    benefitPeriodEnd: response.benefitPeriodEnd,
    ...response.products,
  };
};

const isNotSubscribed = (error: unknown): error is Error =>
  error instanceof Error &&
  error.message === SubscriptionControllerErrorMessage.UserNotSubscribed;

const logEligibilityMismatch = (error: Error) =>
  Logger.error(error, {
    tags: { feature: 'money_account_plus', operation: 'benefits_not_eligible' },
  });

/**
 * Maps current-period Plus benefit usage for Member pricing.
 *
 * The data source comes from `getMembershipBenefitsMode`, so it follows the
 * stored status rather than access. This hook refetches on every mount so
 * returning to Pro Hub or a benefit detail screen after a trade shows the
 * latest usage. `past_due` and `awaiting_funds` get Empty so we don't render
 * a snapshot core is about to delete, even when access settles to Eligible.
 * `paused` and `unpaid` are Deactivated: the client controller refuses
 * getBenefits for them and drops an `eligible: false` payload, so this hook
 * reads SubscriptionService and shows the current period's usage with the
 * waiver off. A provisional subscriber whose benefits response has
 * `eligible: false`, throws UserNotSubscribed, or fails validation because
 * usage fields are omitted gets Pending. An active or trialing subscriber
 * whose response is still not eligible gets Unavailable. Subscription status,
 * id, and period end are part of the benefits query key, so confirming a
 * provisional membership fetches again instead of reusing that response, and
 * a new paused period does not reuse old usage.
 *
 * @returns Mapped trade-allowance rows and the shared reset date.
 */
export function useMoneyAccountPlusBenefits(): MoneyAccountPlusBenefits {
  const { access, isSubscriptionsSettled } = useMoneyAccountPlusAccessState();
  const isSignedIn = useSelector(selectIsSignedIn);
  const isUnlocked = Boolean(useSelector(selectIsUnlocked));
  const benefits = useSelector(selectSubscriptionBenefits);
  const plusSubscription = useSelector(selectMoneyAccountPlusSubscription);
  const queryClient = useQueryClient();

  const status = plusSubscription?.status;
  const benefitsMode = getMembershipBenefitsMode(status);
  const isHubSubscriber = access === MoneyAccountPlusAccess.Subscriber;
  const isDeactivatedMembership =
    benefitsMode === MembershipBenefitsMode.Paused;
  const canLoadBenefits = benefitsMode !== MembershipBenefitsMode.None;
  const canFetch = canLoadBenefits && isSignedIn && isUnlocked;
  const isConfirmedMember = isConfirmedSubscriptionStatus(status);

  const {
    data,
    isPending,
    isFetching,
    fetchStatus,
    isFetchedAfterMount,
    isError,
    error,
    refetch,
  } = useQuery({
    // A cached UserNotSubscribed, ineligible response, or StructError belongs
    // to the status that produced it. Confirming a provisional membership must
    // not reuse it. Paused usage belongs to one plan and billing period, so a
    // new plan or period with the same status fetches again.
    queryKey: [
      ...BENEFITS_QUERY_KEY,
      status,
      plusSubscription?.id,
      plusSubscription?.currentPeriodEnd,
    ],
    queryFn: async (): Promise<SubscriptionBenefitsResponse> => {
      if (isDeactivatedMembership) {
        // Optional messenger client: absent when the subscription build omits it.
        const subscriptionService = Engine.context.SubscriptionService;
        if (!subscriptionService) {
          throw new Error('SubscriptionService is unavailable');
        }
        return subscriptionService.getBenefits();
      }

      try {
        const response =
          await Engine.context.SubscriptionController.getBenefits();
        if (isConfirmedMember && !response.eligible) {
          logEligibilityMismatch(
            new Error(SubscriptionControllerErrorMessage.UserNotSubscribed),
          );
        }
        return response;
      } catch (cause) {
        if (isConfirmedMember && isNotSubscribed(cause)) {
          logEligibilityMismatch(cause);
        }
        throw cause;
      }
    },
    enabled: canFetch && isSubscriptionsSettled,
    refetchOnMount: 'always',
    retry: false,
    // Off so queryFn cannot run before enabled:false commits after auto-lock.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!isSignedIn || !isUnlocked) {
      queryClient.removeQueries({ queryKey: BENEFITS_QUERY_KEY });
    }
  }, [isSignedIn, isUnlocked, queryClient]);

  const retry = useCallback(() => {
    refetch({ cancelRefetch: false }).catch(() => {
      // Query status already reflects the failure.
    });
  }, [refetch]);

  // A query disabled at mount skips refetchOnMount when its cache is fresh.
  useEffect(() => {
    if (
      canFetch &&
      isSubscriptionsSettled &&
      !isFetchedAfterMount &&
      fetchStatus === 'idle'
    ) {
      retry();
    }
  }, [
    canFetch,
    isSubscriptionsSettled,
    isFetchedAfterMount,
    fetchStatus,
    retry,
  ]);

  const isUserNotSubscribedError = isNotSubscribed(error);
  // A provisional response omits required usage fields. superstruct throws
  // before the controller can read `eligible`.
  const isIncompleteBenefitsResponse =
    error instanceof Error && error.name === 'StructError';
  const isIneligibleResponse =
    !isDeactivatedMembership &&
    !isFetching &&
    !isError &&
    data?.eligible === false;

  // Controller state only keeps eligible snapshots. Paused usage lives on the
  // service response, including when Redux still holds an older snapshot.
  const pausedSnapshot = useMemo(
    () =>
      isDeactivatedMembership && data
        ? (toPausedBenefitsSnapshot(data) ?? undefined)
        : undefined,
    [isDeactivatedMembership, data],
  );
  const benefitsForDisplay = isDeactivatedMembership
    ? pausedSnapshot
    : benefits;
  const hasDisplay = benefitsForDisplay !== undefined;
  const isRefreshing =
    hasDisplay && canFetch && isFetching && !isFetchedAfterMount;

  const items = useMemo(
    () => mapPlusBenefitsToTradeAllowances(benefitsForDisplay),
    [benefitsForDisplay],
  );
  const lifetimeEarnings = getLifetimeEarnings(
    isDeactivatedMembership ? data?.products : benefits,
  );
  const benefitPeriodEnd = benefitsForDisplay?.benefitPeriodEnd ?? undefined;
  const isCancellationEndingBeforeReset = ((): boolean => {
    if (!plusSubscription?.cancelAtPeriodEnd) {
      return false;
    }
    const periodEndMs = plusSubscription.currentPeriodEnd
      ? Date.parse(plusSubscription.currentPeriodEnd)
      : Number.NaN;
    if (Number.isNaN(periodEndMs)) {
      return false;
    }
    if (periodEndMs <= Date.now()) {
      return true;
    }
    const benefitEndMs = benefitPeriodEnd
      ? Date.parse(benefitPeriodEnd)
      : Number.NaN;
    return !Number.isNaN(benefitEndMs) && benefitEndMs >= periodEndMs;
  })();

  // Monthly reset day, pinned to en-US to match Manage membership ("Jan 1, 2027").
  // Hidden when the membership is deactivated, when a pending cancel ends on or
  // before the next reset, or when the response omits benefitPeriodEnd.
  const resetsOn =
    isDeactivatedMembership || isCancellationEndingBeforeReset
      ? undefined
      : formatSubscriptionPeriodEnd(benefitPeriodEnd, {
          locale: 'en-US',
          exclusivePeriodEnd: false,
        });

  // No stored plan yet: wait for subscriptions unless an entitlement already
  // makes this a hub subscriber.
  if (!plusSubscription && !isHubSubscriber) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Loading,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  // past_due, awaiting_funds, and ended plans have no usage to show. Core
  // wipes benefits on the subscriptions refresh. This does not depend on
  // access, which can settle to Eligible for these statuses.
  if (!canLoadBenefits) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Empty,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  if (
    !hasDisplay &&
    canFetch &&
    !isError &&
    (isPending ||
      isFetching ||
      (fetchStatus === 'idle' && !isFetchedAfterMount))
  ) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Loading,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  // getBenefits() resolves with eligible: false or throws UserNotSubscribed
  // when the response is not eligible. A provisional response can also fail
  // validation because usage fields are omitted. Either way the membership is
  // still being confirmed. A confirmed member who is reported not eligible is
  // a mismatch with the benefits ledger.
  if (
    !hasDisplay &&
    canFetch &&
    status === SUBSCRIPTION_STATUSES.provisional &&
    ((isError && (isUserNotSubscribedError || isIncompleteBenefitsResponse)) ||
      isIneligibleResponse)
  ) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Pending,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  if (
    !hasDisplay &&
    canFetch &&
    isConfirmedMember &&
    ((isError && isUserNotSubscribedError) || isIneligibleResponse)
  ) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Unavailable,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  if (!hasDisplay && canFetch && isError) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Failed,
      items: [],
      lifetimeEarnings: EMPTY_LIFETIME_EARNINGS,
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  if (items.length === 0) {
    return {
      status: MoneyAccountPlusBenefitsStatus.Empty,
      items: [],
      lifetimeEarnings,
      resetsOn,
      retry,
      benefitsPaused: false,
      isRefreshing: false,
    };
  }

  return {
    status:
      items.length < PLUS_BENEFIT_PRODUCT_COUNT
        ? MoneyAccountPlusBenefitsStatus.Incomplete
        : MoneyAccountPlusBenefitsStatus.Ready,
    items,
    lifetimeEarnings,
    resetsOn,
    retry,
    benefitsPaused: isDeactivatedMembership,
    isRefreshing,
  };
}
