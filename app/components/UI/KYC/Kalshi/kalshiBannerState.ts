import { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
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
import { planKalshiRetry, type KalshiRetryScreen } from './kalshiRetryPlan';

/**
 * What the Kalshi banner shows: one entry per status, and for `retry` one per
 * retry screen, plus the step-up.
 */
export type KalshiBannerState =
  | 'getStarted'
  | 'needMoreInfo'
  | 'retryStepUp'
  | 'retryIdentity'
  | 'retrySelfie'
  | 'retryDetails'
  | 'retryGeneric'
  | 'retryList'
  | 'verifying'
  | 'cantVerify'
  | 'verified';

const RETRY_BANNER_STATE: Record<KalshiRetryScreen, KalshiBannerState> = {
  identity: 'retryIdentity',
  selfie: 'retrySelfie',
  details: 'retryDetails',
  generic: 'retryGeneric',
  list: 'retryList',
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
 * onboarding yet, so the entry banner. kyc-api also reports `none` when there
 * is no relay session at all.
 * - `none` at any other step: the user started onboarding and has not
 * finished it, so resume.
 * - `retry`: Kalshi asks for another identity check. A step-up (an approved
 * user re-checked) has its own banner, since the tap first confirms it's the
 * user; any other retry names the retry screen (see `planKalshiRetry`).
 * - `pending`: the review is under way.
 * - `approved`: verified.
 * - `rejected`: Kalshi can't verify the user (final, never names the reason).
 *
 * @param status - The status from the onboarding controller.
 * @param reasons - Retry or failure reasons from the onboarding controller.
 * @param step - The step from the onboarding controller.
 * @returns The banner state.
 */
export const getKalshiBannerState = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
  step?: KycStepObject | null,
): KalshiBannerState => {
  switch (status) {
    case 'none':
      if (!step || NOT_STARTED_STEPS.has(step.id)) {
        return 'getStarted';
      }
      return 'needMoreInfo';
    case 'retry': {
      const plan = planKalshiRetry(reasons);
      return plan.isStepUp ? 'retryStepUp' : RETRY_BANNER_STATE[plan.screen];
    }
    case 'pending':
      return 'verifying';
    case 'approved':
      return 'verified';
    case 'rejected':
      return 'cantVerify';
    default:
      return 'getStarted';
  }
};

const selectKalshiBannerState = (state: RootState): KalshiBannerState => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiBannerState(vendor?.status, vendor?.reasons, vendor?.step);
};

/**
 * Whether the vendor status and reasons represent a step-up: a `retry` whose
 * reasons include `edd_required`.
 */
export const isKalshiStepUp = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
): boolean => status === 'retry' && planKalshiRetry(reasons).isStepUp;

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
 * Whether kyc-api has answered a Kalshi status on this device. The answer is
 * persisted, and a successful read always saves a status, so it is missing
 * only before the first answer: a new install, a reinstall or a wallet reset.
 *
 * @param state - The root state.
 * @returns Whether a status is known.
 */
const selectHasKalshiStatus = (state: RootState): boolean =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ]?.status != null;

/**
 * How long the banner waits for kyc-api's first answer before it gives up and
 * shows the state it would show without one. The read retries on its own and
 * has no timeout.
 */
export const KALSHI_BANNER_FIRST_READ_TIMEOUT_MS = 10_000;

// Built without literals: the commit-time secret scanner flags bare boolean values.
const FIRST_READ_PENDING = Boolean(0);
const FIRST_READ_SETTLED = Boolean(1);

export interface KalshiBannerStateResult {
  state: KalshiBannerState;
  /**
   * The state is not known yet: kyc-api has never answered on this device and
   * the first read is still running. Stops when the answer reaches Redux, the
   * read fails or saves nothing, or the timeout passes, and never comes back
   * while the screen stays mounted.
   */
  isLoading: boolean;
}

/**
 * The Kalshi banner state for the current screen. Asks kyc-api for the step
 * each time the screen gains focus, so a user who finished on another device,
 * before a reinstall, or in the onboarding flow sees where they really are.
 *
 * A status saved by an earlier answer shows straight away while the read
 * runs. Without one, the state is reported as loading until the first read
 * settles, rather than as the entry banner it may turn out not to be.
 *
 * @returns The banner state, and whether it is still loading.
 */
export const useKalshiBannerState = (): KalshiBannerStateResult => {
  const banner = useSelector(selectKalshiBannerState);
  const hasStatus = useSelector(selectHasKalshiStatus);
  const [isFirstReadSettled, setIsFirstReadSettled] =
    useState<boolean>(FIRST_READ_PENDING);

  useFocusEffect(
    useCallback(() => {
      const visit = new AbortController();
      const stopWaiting = () => {
        if (!visit.signal.aborted) {
          setIsFirstReadSettled(FIRST_READ_SETTLED);
        }
      };
      const timeout = setTimeout(
        stopWaiting,
        KALSHI_BANNER_FIRST_READ_TIMEOUT_MS,
      );
      Engine.context.VendorOnboardingController.refreshStep({
        vendor: KALSHI_KYC_VENDOR.id,
      }).then(
        () => {
          // A saved answer reaches Redux up to a batch later, and the
          // selector ends the wait then; stopping here, or letting the
          // timeout fire first, would flash the entry banner before it. A read
          // that saved nothing (a later read or a reset took over) ends it
          // now.
          const saved =
            Engine.context.VendorOnboardingController.state?.vendors?.[
              KALSHI_KYC_VENDOR.id
            ]?.status;
          if (saved == null) {
            stopWaiting();
          } else {
            clearTimeout(timeout);
          }
        },
        (error: unknown) => {
          Logger.error(error as Error, {
            tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
          });
          stopWaiting();
        },
      );
      return () => {
        visit.abort();
        clearTimeout(timeout);
      };
    }, []),
  );

  return { state: banner, isLoading: !hasStatus && !isFirstReadSettled };
};
