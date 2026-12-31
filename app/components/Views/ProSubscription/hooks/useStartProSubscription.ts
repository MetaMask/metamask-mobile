import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import {
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SubscriptionDelegationServiceErrorMessage,
} from '@metamask/subscription-controller';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { isValidHexAddress } from '@metamask/utils';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';
import type { Json } from '@metamask/type-utils';
import { v1 as random } from 'uuid';
import { requestCardOrangePremiumApproval } from '../../../UI/Card/util/requestCardOrangePremiumApproval';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import { ApprovalTypes } from '../../../../core/RPCMethods/RPCMethodMiddleware';
import { isProduction } from '../../../../util/environment';
import { isConfirmedSubscriptionStatus } from '../../../../util/subscription/moneyAccountPlusStatus';
import Logger from '../../../../util/Logger';
import {
  getSubscriptionApiErrorCode,
  SUBSCRIPTION_API_ERROR_CODES,
} from '../../../../util/subscription/subscriptionApiError';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { useMoneyAccountDeposit } from '../../../UI/Money/hooks/useMoneyAccount';
import { MoneyAccountAccessBlockedError } from '../../../UI/Money/utils/moneyAccountAccess';
import { createMoneyAccountBatchId } from '../../../UI/Money/utils/createMoneyAccountBatchId';
import type { ConfirmMembershipRequestData } from '../../../Approvals/ConfirmMembershipApproval/ConfirmMembershipApproval.types';
import I18n, { strings } from '../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../util/intl';
import type { SelectedPlusPlan } from '../screens/Benefits/utils/getSelectedPlusPlan';
import {
  clearMoneyAccountPlusTrialEligibilityCache,
  fetchPlusTrialEligibility,
  refreshMoneyAccountPlusTrialEligibility,
} from '../../../hooks/moneyAccountPlusTrialEligibility';
import {
  membershipTopUpAwaitsExternalFunds,
  resolveProSubscriptionStartOutcome,
  type StartProSubscriptionOutcome,
} from '../utils/proSubscriptionPaymentStatus';
import { getMembershipTopUpAmountUsd } from '../../shared/pro/membershipFundingAmount';
import { waitForMembershipTopUp } from '../utils/waitForMembershipTopUp';
import { SUBSCRIPTION_ALREADY_STARTING_MESSAGE } from './isSubscriptionAlreadyStartingError';

const PAYMENT_UNAVAILABLE_ERROR =
  'Money Account subscription payment is unavailable';

function isHexAddress(value: string | undefined): value is Hex {
  return isStrictHexString(value) && isValidHexAddress(value);
}

type InitiateDeposit = ReturnType<
  typeof useMoneyAccountDeposit
>['initiateDeposit'];

function selectedFiatPaymentMethodId(
  transactionId: string,
): string | undefined {
  return Engine.context.TransactionPayController?.state.transactionData[
    transactionId
  ]?.fiatPayment?.selectedPaymentMethodId;
}

/**
 * Opens a membership-subscription top-up for the mUSD shortfall and waits
 * until the user approves that batch (see `waitForMembershipTopUp` for why
 * approval is enough). Subscribes before the deposit is submitted, and
 * cancels the waiter if deposit setup fails.
 *
 * @param initiateDeposit - Money Account deposit starter.
 * @param balance - Current mUSD balance in base units.
 * @param requiredBalance - Required mUSD balance in base units.
 * @returns The approved top-up transaction.
 */
async function topUpMembershipShortfall(
  initiateDeposit: InitiateDeposit,
  balance: string,
  requiredBalance: string,
): Promise<TransactionMeta> {
  const batchId = createMoneyAccountBatchId();
  const { promise, cancel } = waitForMembershipTopUp(batchId);

  try {
    await initiateDeposit({
      batchId,
      amount: getMembershipTopUpAmountUsd(balance, requiredBalance),
      transactionType: TransactionType.membershipSubscription,
      forceBottomSheet: true,
    });
  } catch (error) {
    cancel();
    throw error;
  }

  return await promise;
}

// UTC, not the device time zone. Your plan and Pro Hub show the subscription
// period end as a UTC day, so the day the member agrees to here must be that
// same day.
const MEMBERSHIP_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
};

/**
 * Formats a membership billing or renew date as a UTC calendar day, in the
 * device locale.
 *
 * @param date - Date to format.
 * @returns Localized date string (e.g. "Nov 5, 2026").
 */
function formatMembershipDate(date: Date): string {
  return getIntlDateTimeFormatter(I18n.locale, MEMBERSHIP_DATE_FORMAT).format(
    date,
  );
}

/**
 * Adds calendar months on the UTC calendar and clamps the day to the last
 * day of the target month. January 31 plus one month is February 28 or 29.
 *
 * @param date - Starting date.
 * @param months - Number of calendar months to add.
 * @returns A new date in the target month, keeping the original UTC time of day.
 */
function addCalendarMonths(date: Date, months: number): Date {
  const monthIndex = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDayOfMonth);

  return new Date(
    Date.UTC(
      year,
      month,
      day,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

/**
 * Builds the `requestData` payload for a `confirm_membership` approval.
 *
 * Annual plans show an equivalent monthly amount (`amount / 12`, rounded to
 * cents) in the sheet hero. The Total row and the authorization disclaimer
 * use the full plan amount and the plan interval.
 *
 * @param plan - Checkout-ready Plus plan.
 * @param isTrial - Whether Benefits determined this user can start a trial.
 * @param now - Reference date for billed-on / renew calculations.
 * @returns Approval request data for ConfirmMembershipApproval.
 */
export function buildConfirmMembershipRequestData(
  plan: SelectedPlusPlan,
  isTrial: boolean,
  now: Date = new Date(),
): ConfirmMembershipRequestData & Record<string, Json> {
  const isAnnual = plan.interval === RECURRING_INTERVALS.year;
  const totalAmount = new BigNumber(plan.amount).decimalPlaces(2).toFixed(2);
  const monthlyAmount = isAnnual
    ? new BigNumber(plan.amount).dividedBy(12).decimalPlaces(2).toFixed(2)
    : totalAmount;

  const { trialPeriodDays } = plan;
  if (isTrial && trialPeriodDays !== undefined && trialPeriodDays > 0) {
    const billedOnDate = new Date(now);
    billedOnDate.setUTCDate(billedOnDate.getUTCDate() + trialPeriodDays);
    const billedOn = formatMembershipDate(billedOnDate);

    return {
      monthlyAmount,
      totalAmount,
      isAnnual,
      renewDate: billedOn,
      isTrial: true,
      billedOn,
    };
  }

  const renewDate = addCalendarMonths(now, isAnnual ? 12 : 1);

  return {
    monthlyAmount,
    totalAmount,
    isAnnual,
    renewDate: formatMembershipDate(renewDate),
  };
}

/**
 * Expected checkout result: the cached trial answer is no longer true.
 * This is not a failed start, so it is not logged and it does not show the
 * join error. Checkout stops, and Benefits reloads the paid offer.
 */
class PlusTrialUnavailableError extends Error {
  constructor() {
    super('Plus trial is no longer available');
    this.name = 'PlusTrialUnavailableError';
  }
}

/**
 * Reloads subscription history and asks the controller again before checkout
 * continues. Benefits can still be showing a cached eligible answer from
 * another session on this phone.
 *
 * A false answer refreshes the open Benefits screen and stops checkout. A
 * rejected call still throws, so the user can retry, and the cached answer
 * stays in place.
 */
async function assertStillEligibleForPlusTrial(): Promise<void> {
  const isEligible = await fetchPlusTrialEligibility();
  if (isEligible) {
    return;
  }

  await refreshMoneyAccountPlusTrialEligibility(ReactQueryService.queryClient);
  throw new PlusTrialUnavailableError();
}

/**
 * Raises a `confirm_membership` approval and waits for the user to accept or
 * reject it. Rejection propagates so the caller can treat it as a user cancel.
 *
 * @param plan - Checkout-ready Plus plan.
 * @param isTrial - Whether Benefits already loaded a trial for this user.
 */
async function requestMembershipConsent(
  plan: SelectedPlusPlan,
  isTrial: boolean,
): Promise<void> {
  await Engine.context.ApprovalController.add({
    id: random(),
    origin: ORIGIN_METAMASK,
    type: ApprovalTypes.CONFIRM_MEMBERSHIP,
    requestData: buildConfirmMembershipRequestData(plan, isTrial),
  });
}

const SUBSCRIPTION_START_ERROR_LOG_OPTIONS = {
  tags: {
    feature: 'pro-subscription',
  },
  context: {
    name: 'start_pro_subscription',
    data: {
      paymentType: 'crypto',
      cryptoAuthMethod: 'delegation',
    },
  },
} as const;

const MAX_ERROR_CAUSE_DEPTH = 4;

/**
 * Dev logging prints `error.message` and drops `error.cause`.
 * `SubscriptionServiceError` keeps the API status and body on `cause`.
 *
 * @param cause - Nested error from the failed subscription request.
 * @param depth - How many cause levels have already been walked.
 * @returns A single-line description of the underlying error.
 */
function describeErrorCause(cause: unknown, depth = 0): string | undefined {
  if (depth >= MAX_ERROR_CAUSE_DEPTH || cause == null) {
    return undefined;
  }

  if (!(cause instanceof Error)) {
    return typeof cause === 'string' ? cause : undefined;
  }

  const httpStatus =
    'httpStatus' in cause &&
    (typeof cause.httpStatus === 'number' ||
      typeof cause.httpStatus === 'string')
      ? `, httpStatus: ${cause.httpStatus}`
      : '';
  const summary = `${cause.name}: ${cause.message}${httpStatus}`;
  const nestedCause = describeErrorCause(cause.cause, depth + 1);
  return nestedCause ? `${summary} | cause: ${nestedCause}` : summary;
}

/**
 * Builds the error passed to the logger so the Metro warning includes the
 * underlying request failure.
 *
 * @param error - Error caught while starting the subscription.
 * @returns The original error, or a copy whose message includes the cause.
 */
function formatErrorForLog(error: Error): Error {
  const causeDetails = describeErrorCause(error.cause);
  if (!causeDetails) {
    return error;
  }

  const errorWithCause = new Error(`${error.message} | cause: ${causeDetails}`);
  errorWithCause.name = error.name;
  return errorWithCause;
}

interface SubscriptionPayment {
  payerAddress: Hex;
  chainId: Hex;
}

/**
 * Requires a Money Account payer and vault chain id before checkout starts.
 *
 * @param payerAddress - Primary Money Account address.
 * @param chainId - Vault chain id from the Money Account feature flag.
 * @returns Validated payer address and chain id.
 */
function requireSubscriptionPayment(
  payerAddress: string | undefined,
  chainId: string | undefined,
): SubscriptionPayment {
  if (!isHexAddress(payerAddress) || !isStrictHexString(chainId)) {
    throw new Error(PAYMENT_UNAVAILABLE_ERROR);
  }

  return { payerAddress, chainId };
}

/**
 * Maps a failed subscription start to the message shown on the join screen.
 *
 * @param error - Error caught while starting the subscription.
 * @returns Localized join, access-blocked, or insufficient-balance copy.
 */
function getStartSubscriptionErrorMessage(error: Error): string {
  if (error instanceof MoneyAccountAccessBlockedError) {
    return strings(
      error.reason === 'geo_blocked'
        ? 'pro_subscription.join_error_geo_blocked'
        : 'pro_subscription.join_error_feature_disabled',
    );
  }

  if (
    getSubscriptionApiErrorCode(error) ===
    SUBSCRIPTION_API_ERROR_CODES.SUBSCRIPTION_REFUND_LIMIT_REACHED
  ) {
    return strings('pro_subscription.join_error_refund_limit');
  }

  const isInsufficientBalanceError =
    error.message ===
    SubscriptionDelegationServiceErrorMessage.InsufficientBalance;

  return strings(
    isInsufficientBalanceError
      ? 'pro_subscription.insufficient_balance'
      : 'pro_subscription.join_error',
  );
}

/**
 * Logs a failed subscription start, updates the join error when the hook is
 * still mounted, and rethrows so the caller can stop the flow. User
 * rejections are not logged; they clear any previous join error.
 *
 * @param error - Failure from balance check, top-up, or delegation start.
 * A trial that is no longer available is rethrown without logging.
 * @param isMounted - Whether the hook is still mounted.
 * @param setMessage - Join-screen error setter.
 */
function reportStartSubscriptionError(
  error: unknown,
  isMounted: boolean,
  setMessage: (message: string | undefined) => void,
): never {
  if (error instanceof PlusTrialUnavailableError) {
    throw error;
  }

  const loggedError = error instanceof Error ? error : new Error(String(error));

  if (isUserRejectedError(loggedError, loggedError.message)) {
    if (isMounted) {
      setMessage(undefined);
    }
    throw loggedError;
  }

  const causeDetails = describeErrorCause(loggedError.cause);
  Logger.error(formatErrorForLog(loggedError), {
    ...SUBSCRIPTION_START_ERROR_LOG_OPTIONS,
    ...(causeDetails ? { extras: { cause: causeDetails } } : {}),
  });
  if (isMounted) {
    setMessage(getStartSubscriptionErrorMessage(loggedError));
  }
  throw loggedError;
}

export interface StartProSubscriptionResult {
  outcome: StartProSubscriptionOutcome;
}

export interface StartProSubscriptionOptions {
  isTrial?: boolean;
  /**
   * When true outside production, asks the Subscription API to attach a
   * Stripe test clock. Ignored in production builds.
   */
  enableTestClocks?: boolean;
}

export interface UseStartProSubscriptionResult {
  startSubscription: (
    plan: SelectedPlusPlan,
    options?: StartProSubscriptionOptions,
  ) => Promise<StartProSubscriptionResult>;
  isSubmitting: boolean;
  errorMessage: string | undefined;
}

/**
 * Starts a Money Account Plus subscription using the client-owned checkout
 * flow from MetaMask/core#10666:
 * 1. `checkMoneyAccountBalance`
 * 2. Obtain consent before starting:
 * - Sufficient balance: raise a `confirm_membership` approval and wait for
 * the user to accept it.
 * - Shortfall: open a `membershipSubscription` MetaMask Pay top-up for the
 * shortfall and wait for the user to approve it. The server keeps the
 * subscription provisional until the funds land, and cancels it if they
 * don't arrive within its grace period.
 * 3. Call `SubscriptionDelegationService:startSubscriptionWithDelegation`
 *
 * `@metamask/subscription-controller` 13 removed `skipApproval`. The service
 * expects the caller to obtain consent before the call.
 *
 * Resolves after the subscription starts. A crypto payment, whether the Money
 * Account already held the mUSD or MetaMask Pay moved crypto, returns `ready`
 * and the caller shows the success screen. An on-ramp or card top-up that is
 * still provisional or awaiting funds returns `processing`; the caller shows
 * a toast and opens Pro Hub.
 * This hook does not navigate. The delegation start refreshes subscriptions
 * before it resolves.
 *
 * @returns Subscription start callback and its request state.
 */
export function useStartProSubscription(): UseStartProSubscriptionResult {
  const moneyAccount = useSelector(selectPrimaryMoneyAccount);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const { initiateDeposit } = useMoneyAccountDeposit();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const startSubscription = useCallback(
    async (
      plan: SelectedPlusPlan,
      options?: StartProSubscriptionOptions,
    ): Promise<StartProSubscriptionResult> => {
      if (isSubmittingRef.current) {
        throw new Error(SUBSCRIPTION_ALREADY_STARTING_MESSAGE);
      }

      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setErrorMessage(undefined);

      try {
        const { payerAddress, chainId } = requireSubscriptionPayment(
          moneyAccount?.address,
          vaultConfig?.chainId,
        );

        const { SubscriptionDelegationService } = Engine.context;
        const subscriptionParams = {
          product: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
          recurringInterval: plan.interval,
          payerAddress,
        };
        const { hasSufficientBalance, balance, requiredBalance } =
          await SubscriptionDelegationService.checkMoneyAccountBalance(
            subscriptionParams,
          );

        // Recheck on both the funded and top-up paths. Core recomputes the
        // trial at checkout, so a stale cached answer must not reach it.
        if (options?.isTrial) {
          await assertStillEligibleForPlusTrial();
        }

        let awaitsExternalFunds = false;
        if (hasSufficientBalance) {
          await requestMembershipConsent(plan, options?.isTrial ?? false);
        } else {
          const topUp = await topUpMembershipShortfall(
            initiateDeposit,
            balance,
            requiredBalance,
          );
          awaitsExternalFunds = membershipTopUpAwaitsExternalFunds(
            Boolean(topUp.metamaskPay?.fiat),
            selectedFiatPaymentMethodId(topUp.id),
          );
        }

        const useTestClock =
          options?.enableTestClocks === true && !isProduction();
        const startedSubscription =
          await SubscriptionDelegationService.startSubscriptionWithDelegation({
            ...subscriptionParams,
            chainId,
            ...(useTestClock ? { useTestClock: true } : {}),
          });

        // The Benefits screen may still be holding "eligible for trial".
        clearMoneyAccountPlusTrialEligibilityCache(
          ReactQueryService.queryClient,
        );

        if (isConfirmedSubscriptionStatus(startedSubscription.status)) {
          requestCardOrangePremiumApproval({
            subscriptionId: startedSubscription.id,
            status: startedSubscription.status,
          });
        }

        return {
          outcome: resolveProSubscriptionStartOutcome(
            hasSufficientBalance,
            startedSubscription.status,
            awaitsExternalFunds,
          ),
        };
      } catch (error) {
        reportStartSubscriptionError(
          error,
          isMountedRef.current,
          setErrorMessage,
        );
      } finally {
        isSubmittingRef.current = false;
        if (isMountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [initiateDeposit, moneyAccount?.address, vaultConfig?.chainId],
  );

  return { startSubscription, isSubmitting, errorMessage };
}
