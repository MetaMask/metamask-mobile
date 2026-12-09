import { IconName } from '@metamask/design-system-react-native';

export type KalshiStatusHeroArt = 'idScan' | 'cantVerify';

export interface KalshiChecklistItem {
  code: string;
  icon: IconName;
  titleKey: string;
  descriptionKey?: string;
}

export interface KalshiStatusScreenContent {
  art: KalshiStatusHeroArt;
  titleKey: string;
  bodyKey: string;
  primaryLabelKey: string;
  secondaryLabelKey?: string;
  checklist?: KalshiChecklistItem[];
}

const TITLE_ONE_MORE_STEP =
  'kyc.kalshi_onboarding.status_screen.titles.one_more_step';
const TITLE_A_FEW_MORE_STEPS =
  'kyc.kalshi_onboarding.status_screen.titles.a_few_more_steps';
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

const STEP_UP_REASONS = new Set([
  'document_required',
  'selfie_required',
  'poa_required',
]);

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

const CHECKLIST_ITEMS: Record<string, Omit<KalshiChecklistItem, 'code'>> = {
  document_required: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.document_required_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.document_required_description',
  },
  document_resubmit: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.document_resubmit_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.document_resubmit_description',
  },
  selfie_required: {
    icon: IconName.FaceId,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.selfie_required_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.selfie_required_description',
  },
  selfie_resubmit: {
    icon: IconName.FaceId,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.selfie_resubmit_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.selfie_resubmit_description',
  },
  invalid_phone: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.invalid_phone_title',
  },
  invalid_address: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.invalid_address_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.invalid_address_description',
  },
  poa_required: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.poa_required_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.poa_required_description',
  },
  poa_resubmit: {
    icon: IconName.Card,
    titleKey:
      'kyc.kalshi_onboarding.status_screen.checklist.poa_resubmit_title',
    descriptionKey:
      'kyc.kalshi_onboarding.status_screen.checklist.poa_resubmit_description',
  },
};

const REJECTED_SCREEN_CONTENT: KalshiStatusScreenContent = {
  art: 'cantVerify',
  titleKey: TITLE_REJECTED,
  bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.rejected',
  primaryLabelKey: ACTION_GOT_IT,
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
 * Maps retry reasons from kyc-api to the Kalshi retry screen content.
 *
 * @param reasons - Retry reasons returned by VendorOnboardingController.
 * @returns The retry screen content (single-reason prompt or multi-item checklist).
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

  const checklist = actionableReasons
    .map((code) => {
      const item = CHECKLIST_ITEMS[code];
      return item ? { code, ...item } : null;
    })
    .filter((item): item is KalshiChecklistItem => item !== null);

  if (checklist.length === 0) {
    return GENERIC_RETRY_CONTENT;
  }

  const allStepUps = actionableReasons.every((code) =>
    STEP_UP_REASONS.has(code),
  );

  return {
    art: 'idScan',
    titleKey: allStepUps ? TITLE_A_FEW_MORE_STEPS : TITLE_FIX_DETAILS,
    bodyKey: 'kyc.kalshi_onboarding.status_screen.bodies.checklist_intro',
    primaryLabelKey: ACTION_CONTINUE,
    secondaryLabelKey: ACTION_NOT_NOW,
    checklist,
  };
};
