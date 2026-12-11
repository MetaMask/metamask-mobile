export type KalshiStatusHeroArt = 'idScan' | 'cantVerify';

export interface KalshiStatusScreenContent {
  art: KalshiStatusHeroArt;
  titleKey: string;
  bodyKey: string;
  primaryLabelKey: string;
  secondaryLabelKey?: string;
}

const TITLE_ONE_MORE_STEP =
  'kyc.kalshi_onboarding.status_screen.titles.one_more_step';
const TITLE_FIX_DETAILS =
  'kyc.kalshi_onboarding.status_screen.titles.fix_details';
const TITLE_REJECTED = 'kyc.kalshi_onboarding.status_screen.titles.rejected';

const ACTION_CONTINUE = 'kyc.kalshi_onboarding.continue';
const ACTION_TRY_AGAIN = 'kyc.kalshi_onboarding.try_again';
const ACTION_NOT_NOW = 'kyc.kalshi_onboarding.not_now';
const ACTION_REDO_FACE_SCAN =
  'kyc.kalshi_onboarding.status_screen.actions.redo_face_scan';
const ACTION_CHECK_DETAILS =
  'kyc.kalshi_onboarding.status_screen.actions.check_details';
const ACTION_UPLOAD_DOCUMENT =
  'kyc.kalshi_onboarding.status_screen.actions.upload_document';
const ACTION_GOT_IT = 'kyc.kalshi_onboarding.status_screen.actions.got_it';

const GENERIC_RETRY_CONTENT: KalshiStatusScreenContent = {
  art: 'idScan',
  titleKey: TITLE_FIX_DETAILS,
  bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.generic_retry',
  primaryLabelKey: ACTION_TRY_AGAIN,
  secondaryLabelKey: ACTION_NOT_NOW,
};

const SINGLE_RETRY_CONTENT: Record<string, KalshiStatusScreenContent> = {
  edd_required: {
    art: 'idScan',
    titleKey: TITLE_ONE_MORE_STEP,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.generic_retry',
    primaryLabelKey: ACTION_TRY_AGAIN,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  document_required: {
    art: 'idScan',
    titleKey: TITLE_ONE_MORE_STEP,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.document_required',
    primaryLabelKey: ACTION_CONTINUE,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  selfie_required: {
    art: 'idScan',
    titleKey: TITLE_ONE_MORE_STEP,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.selfie_required',
    primaryLabelKey: ACTION_CONTINUE,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  poa_required: {
    art: 'idScan',
    titleKey: TITLE_ONE_MORE_STEP,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.poa_required',
    primaryLabelKey: ACTION_UPLOAD_DOCUMENT,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  document_resubmit: {
    art: 'idScan',
    titleKey: TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.document_resubmit',
    primaryLabelKey: ACTION_TRY_AGAIN,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  selfie_resubmit: {
    art: 'idScan',
    titleKey: TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.selfie_resubmit',
    primaryLabelKey: ACTION_REDO_FACE_SCAN,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  poa_resubmit: {
    art: 'idScan',
    titleKey: TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.poa_resubmit',
    primaryLabelKey: ACTION_UPLOAD_DOCUMENT,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  invalid_phone: {
    art: 'idScan',
    titleKey: TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.invalid_phone',
    primaryLabelKey: ACTION_CHECK_DETAILS,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  invalid_address: {
    art: 'idScan',
    titleKey: TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.invalid_address',
    primaryLabelKey: ACTION_CHECK_DETAILS,
    secondaryLabelKey: ACTION_NOT_NOW,
  },
  other: GENERIC_RETRY_CONTENT,
};

const REJECTED_SCREEN_CONTENT: KalshiStatusScreenContent = {
  art: 'cantVerify',
  titleKey: TITLE_REJECTED,
  bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.rejected',
  primaryLabelKey: ACTION_GOT_IT,
};

const ERROR_SCREEN_CONTENT: KalshiStatusScreenContent = {
  art: 'cantVerify',
  titleKey: 'kyc.kalshi_onboarding.error_title',
  bodyKey: 'kyc.kalshi_onboarding.error_body',
  primaryLabelKey: ACTION_TRY_AGAIN,
};

/**
 * Returns the screen content for a terminal Kalshi KYC rejection (final, never
 * names the reason).
 *
 * @returns The rejected screen content.
 */
export const getKalshiRejectedScreenContent = (): KalshiStatusScreenContent =>
  REJECTED_SCREEN_CONTENT;

/**
 * Returns the screen content for an unexpected Kalshi onboarding error.
 *
 * @returns The error screen content.
 */
export const getKalshiErrorScreenContent = (): KalshiStatusScreenContent =>
  ERROR_SCREEN_CONTENT;

/**
 * Maps retry reasons from kyc-api to the Kalshi retry screen content.
 *
 * @param reasons - Retry reasons returned by VendorOnboardingController.
 * @returns The retry screen content.
 */
export const getKalshiRetryScreenContent = (
  reasons?: readonly string[] | null,
): KalshiStatusScreenContent => {
  const uniqueReasons = Array.from(new Set(reasons ?? []));

  if (uniqueReasons.length === 0) {
    return GENERIC_RETRY_CONTENT;
  }

  // `edd_required` is a flag saying why the session reopened, not an action.
  // When it arrives with actionable reasons, ignore it; alone it uses the
  // neutral generic retry prompt.
  const actionableReasons =
    uniqueReasons.length > 1
      ? uniqueReasons.filter((reason) => reason !== 'edd_required')
      : uniqueReasons;

  if (actionableReasons.length === 1) {
    return SINGLE_RETRY_CONTENT[actionableReasons[0]] ?? GENERIC_RETRY_CONTENT;
  }

  if (
    actionableReasons.length === 2 &&
    actionableReasons.includes('document_required') &&
    actionableReasons.includes('selfie_required')
  ) {
    return {
      art: 'idScan',
      titleKey: TITLE_ONE_MORE_STEP,
      bodyKey:
        'kyc.kalshi_onboarding.status_screen.bodies.document_or_selfie_required',
      primaryLabelKey: ACTION_CONTINUE,
      secondaryLabelKey: ACTION_NOT_NOW,
    };
  }

  return GENERIC_RETRY_CONTENT;
};
