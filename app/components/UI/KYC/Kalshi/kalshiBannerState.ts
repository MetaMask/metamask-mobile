import { useCallback } from 'react';
import { shallowEqual, useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type {
  KycStep,
  KycStepObject,
  KycStepStatus,
} from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';

/**
 * What the Kalshi banner shows, one entry per status (and retry reason) it can
 * be in.
 */
export type KalshiBannerState =
  | 'getStarted'
  | 'needMoreInfo'
  | 'retryEdd'
  | 'retryDocumentRequired'
  | 'retrySelfieRequired'
  | 'retryDocumentOrSelfieRequired'
  | 'retryPoaRequired'
  | 'retryDocumentResubmit'
  | 'retrySelfieResubmit'
  | 'retryPoaResubmit'
  | 'retryInvalidPhone'
  | 'retryInvalidAddress'
  | 'retryOther'
  | 'retryMultiple'
  | 'verifying'
  | 'cantVerify'
  | 'verified';

export interface KalshiBanner {
  state: KalshiBannerState;
  /** Number of actionable retry reasons when `state === 'retryMultiple'`. */
  reasonCount?: number;
}

const SINGLE_RETRY_REASON_MAP: Record<string, KalshiBannerState> = {
  edd_required: 'retryEdd',
  document_required: 'retryDocumentRequired',
  selfie_required: 'retrySelfieRequired',
  poa_required: 'retryPoaRequired',
  document_resubmit: 'retryDocumentResubmit',
  selfie_resubmit: 'retrySelfieResubmit',
  poa_resubmit: 'retryPoaResubmit',
  invalid_phone: 'retryInvalidPhone',
  invalid_address: 'retryInvalidAddress',
  other: 'retryOther',
};

const getRetryBanner = (reasons?: readonly string[] | null): KalshiBanner => {
  const uniqueReasons = Array.from(new Set(reasons ?? []));

  if (uniqueReasons.length === 0) {
    return { state: 'retryOther' };
  }

  // `edd_required` is a flag saying why the session reopened, not an action.
  // When it arrives with actionable reasons, ignore it; alone it maps to `retryEdd`.
  const actionableReasons =
    uniqueReasons.length > 1
      ? uniqueReasons.filter((reason) => reason !== 'edd_required')
      : uniqueReasons;

  if (actionableReasons.length === 1) {
    return {
      state: SINGLE_RETRY_REASON_MAP[actionableReasons[0]] ?? 'retryOther',
    };
  }

  if (
    actionableReasons.length === 2 &&
    actionableReasons.includes('document_required') &&
    actionableReasons.includes('selfie_required')
  ) {
    return { state: 'retryDocumentOrSelfieRequired' };
  }

  return {
    state: 'retryMultiple',
    reasonCount: actionableReasons.length,
  };
};

/**
 * Steps where the user hasn't started onboarding yet. kyc-api can return
 * these with a session too: `mfa` after a capability authorization expires
 * or is wiped, `terms` after a reinstall or a catalog change.
 */
const NOT_STARTED_STEPS: ReadonlySet<KycStep> = new Set<KycStep>([
  'mfa',
  'terms',
]);

/**
 * Maps the status (and retry reasons) kyc-api reports to the banner to show.
 * The step only matters for `none`.
 *
 * - No status yet (`null` or unset): no session has been started, so the
 * entry banner.
 * - `none` with no step, or at `mfa` or `terms`: the user hasn't started
 * onboarding yet, so the entry banner.
 * - `none` at `decision`: the user has submitted and is waiting for the
 * review, so verifying.
 * - `none` at any other step: the user started onboarding and has not
 * finished it, so resume.
 * - `retry`: Kalshi asks for another identity check, mapped by `reasons`.
 * - `pending`: the review is under way.
 * - `approved`: verified.
 * - `rejected`: Kalshi can't verify the user (final, never names the reason).
 *
 * @param status - The status from the onboarding controller.
 * @param reasons - Retry or failure reasons from the onboarding controller.
 * @param step - The step from the onboarding controller.
 * @returns The banner state and optional retry reason count.
 */
export const getKalshiBannerState = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
  step?: KycStepObject | null,
): KalshiBanner => {
  switch (status) {
    case 'none':
      if (!step || NOT_STARTED_STEPS.has(step.id)) {
        return { state: 'getStarted' };
      }
      return step.id === 'decision'
        ? { state: 'verifying' }
        : { state: 'needMoreInfo' };
    case 'retry':
      return getRetryBanner(reasons);
    case 'pending':
      return { state: 'verifying' };
    case 'approved':
      return { state: 'verified' };
    case 'rejected':
      return { state: 'cantVerify' };
    default:
      return { state: 'getStarted' };
  }
};

const selectKalshiBannerState = (state: RootState): KalshiBanner => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiBannerState(vendor?.status, vendor?.reasons, vendor?.step);
};

/**
 * Whether the vendor status and reasons represent a step-up: a `retry` with
 * multiple unique reasons where `edd_required` is one of them.
 */
export const isKalshiStepUp = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
): boolean => {
  // Count unique reasons, the same way the banner and screen mappings do.
  const unique = new Set(reasons ?? []);
  return status === 'retry' && unique.size > 1 && unique.has('edd_required');
};

/**
 * Asks kyc-api where Kalshi is right now and reports whether the answer is a
 * step-up. A funding screen can be opened long after the last Home focus, so
 * the cached step is not evidence about a refusal that just happened: the
 * caller reads the step at the moment it is refused.
 *
 * A failed read answers `false`. A refusal is not an identity refusal unless
 * kyc-api says so, and the caller falls back to its own error.
 *
 * @returns `true` when the freshly read vendor status and reasons represent a step-up.
 */
export const readKalshiStepUpRequired = async (): Promise<boolean> => {
  const controller = Engine.context.VendorOnboardingController;
  try {
    await controller.refreshStep({ vendor: KALSHI_KYC_VENDOR.id });
  } catch (error) {
    Logger.error(error as Error, {
      tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
    });
    return false;
  }
  const vendor = controller.state.vendors?.[KALSHI_KYC_VENDOR.id];
  return isKalshiStepUp(vendor?.status, vendor?.reasons);
};

/**
 * The Kalshi banner state for the current screen. Asks kyc-api for the step
 * each time the screen gains focus, so a user who finished on another device,
 * before a reinstall, or in the onboarding flow sees where they really are.
 *
 * @returns The banner state and optional retry reason count.
 */
export const useKalshiBannerState = (): KalshiBanner => {
  const banner = useSelector(selectKalshiBannerState, shallowEqual);

  useFocusEffect(
    useCallback(() => {
      Engine.context.VendorOnboardingController.refreshStep({
        vendor: KALSHI_KYC_VENDOR.id,
      }).catch((error: unknown) => {
        Logger.error(error as Error, {
          tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
        });
      });
    }, []),
  );

  return banner;
};
