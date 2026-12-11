import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import { v4 as uuidv4 } from 'uuid';
import {
  isKalshiStepUp,
  type KalshiBannerState,
} from '../../KYC/Kalshi/kalshiBannerState';
import { getPredictSessionId } from './predictSession';

/**
 * `status` of `Predict Account Setup`. The `wallet_*` values are specified by
 * the ticket but ship with wallet activation (KYC-107), not here.
 */
export type PredictAccountSetupStatus =
  | 'prompted'
  | 'started'
  | 'dismissed'
  | 'returned';

/** The card on Predict Home, as `banner_state`. */
export type PredictBannerState =
  | 'get_started'
  | 'need_more_info'
  | 'step_up'
  | 'verifying'
  | 'cant_verify'
  | 'verified';

export const PREDICT_BANNER_STATE: Record<
  KalshiBannerState,
  PredictBannerState
> = {
  getStarted: 'get_started',
  needMoreInfo: 'need_more_info',
  retryEdd: 'need_more_info',
  retryDocumentRequired: 'need_more_info',
  retrySelfieRequired: 'need_more_info',
  retryDocumentOrSelfieRequired: 'need_more_info',
  retryPoaRequired: 'need_more_info',
  retryDocumentResubmit: 'need_more_info',
  retrySelfieResubmit: 'need_more_info',
  retryPoaResubmit: 'need_more_info',
  retryInvalidPhone: 'need_more_info',
  retryInvalidAddress: 'need_more_info',
  retryOther: 'need_more_info',
  retryMultiple: 'need_more_info',
  verifying: 'verifying',
  cantVerify: 'cant_verify',
  verified: 'verified',
};

/**
 * Resolves the analytics `banner_state` for a Kalshi banner. A step-up is a
 * `retry` with multiple reasons including `edd_required`; all other retries
 * report `need_more_info`.
 */
export const getPredictBannerState = (
  bannerState: KalshiBannerState,
  status?: KycStepStatus | null,
  reasons?: readonly string[] | null,
): PredictBannerState =>
  isKalshiStepUp(status, reasons)
    ? 'step_up'
    : PREDICT_BANNER_STATE[bannerState];

/** What the user came back to after the KYC onboarding. Never a reason. */
export type PredictKycResult = 'approved' | 'pending' | 'not_approved';

/**
 * `kyc_result` on `returned`, from the step kyc-api reports. Only a decision
 * has a result; a user who left before it (including a step-up they did not
 * finish) has none.
 */
export const getPredictKycResult = (
  step: KycStepObject | null | undefined,
  status: KycStepStatus | null | undefined,
): PredictKycResult | undefined => {
  if (step?.id !== 'decision') {
    return undefined;
  }
  if (status === 'approved') {
    return 'approved';
  }
  return status === 'rejected' ? 'not_approved' : 'pending';
};

interface AccountSetupVisit {
  sessionId: string;
  kycFlowId?: string;
  prompted: Set<PredictBannerState>;
}

/** A trip into the KYC onboarding the user has not come back from yet. */
interface PendingKycReturn {
  bannerState: PredictBannerState;
  kycFlowId: string;
}

let visit: AccountSetupVisit | undefined;
// Outlives the visit: a user can stay in the onboarding (email codes,
// identity checks) past the 30 minutes that end a visit, and still return.
let pendingReturn: PendingKycReturn | undefined;

/** The setup memory of the current Predict visit (`predict_session_id`). */
const currentVisit = (): AccountSetupVisit => {
  const sessionId = getPredictSessionId();
  if (visit?.sessionId !== sessionId) {
    visit = { sessionId, prompted: new Set() };
  }
  return visit;
};

/** `kyc_flow_id`: created once per visit, reused by every later card event. */
export const getPredictKycFlowId = (): string => {
  const current = currentVisit();
  current.kycFlowId ??= uuidv4();
  return current.kycFlowId;
};

/**
 * Whether this card state has not been prompted yet in this visit. Marks it
 * prompted, so a second call for the same state is `false`.
 */
export const claimPredictBannerPrompt = (
  bannerState: PredictBannerState,
): boolean => {
  const { prompted } = currentVisit();
  if (prompted.has(bannerState)) {
    return false;
  }
  prompted.add(bannerState);
  return true;
};

/** The user left Home for the KYC onboarding from this card. */
export const markPredictKycStarted = (
  bannerState: PredictBannerState,
  kycFlowId: string,
): void => {
  pendingReturn = { bannerState, kycFlowId };
};

/**
 * The trip into the KYC onboarding the user is back from, once: it is
 * cleared, so a later focus of Home is not another return. It keeps the
 * `kyc_flow_id` it started with, even when the visit has ended since.
 * `undefined` when the user did not leave for the onboarding.
 */
export const takePredictKycReturn = (): PendingKycReturn | undefined => {
  const taken = pendingReturn;
  pendingReturn = undefined;
  return taken;
};

/** Ends the setup memory. For tests. */
export const resetPredictAccountSetupForTesting = () => {
  visit = undefined;
  pendingReturn = undefined;
};
