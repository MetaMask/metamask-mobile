// PROTOTYPE-DO-NOT-MERGE
/**
 * The KYC error scenarios from the SLE-25 failure-reasons board (Figma file
 * 6QSgmsL8pDFWqNd7of3cKr, board 77:497, v4 rows 01 to 11). Each board row
 * bundles the George/Kalshi codes that share one card, screen and next step.
 * Copy is the board's placeholder copy, not final.
 *
 * The screen body shows the row's first code; the other codes' lines are kept
 * here so the copy stays in one place.
 */

/** Board tones: neutral (!) step-up and one more step, amber (!) fix it, red X final. */
export type PrototypeErrorTone = 'neutral' | 'amber' | 'red';

/** One code and the recovery line the screen shows for it. */
export interface PrototypeErrorCode {
  code: string;
  body: string;
}

/** A stand-in for a view the error flow leads to but the prototype doesn't build. */
export interface PrototypeErrorStub {
  /** Names the destination, e.g. "Stub: KP21 ID and selfie (Sumsub)". */
  title: string;
  /** The code that leads here. */
  code: string;
}

/** A checklist row on the multi-item screen. */
export interface PrototypeErrorChecklistItem {
  title: string;
  description: string;
  code: string;
}

export interface PrototypeErrorScenario {
  /** The board row, "01" to "11". */
  id: PrototypeErrorScenarioId;
  /** The row's title on the board. */
  title: string;
  tone: PrototypeErrorTone;
  /** The codes the row covers, first one drives the screen body. */
  codes: readonly PrototypeErrorCode[];
  /** The Figma lane node for the row on the board. */
  boardNode: string;
  card: {
    title: string;
    body: string;
    /** No CTA on the final row (the board's "dismiss only"). */
    action?: string;
  };
  screen: {
    title: string;
    /** The checklist variant (row 11) lists items instead of one body line. */
    checklist?: readonly PrototypeErrorChecklistItem[];
    primary: string;
    secondary: string;
    /** What the secondary button does: leave the flow, or open the follow-on stub. */
    secondaryAction: 'leave' | 'followOnStub';
  };
  /**
   * Where the primary CTA goes: a chain of stubs walked in order (the last one
   * closes to Predictions), the real KP23 step-up page first, or straight back
   * to Predictions (final row's Done).
   */
  primaryAction: 'stubs' | 'stepUpThenStubs' | 'leave';
  stubs: readonly PrototypeErrorStub[];
  /** The follow-on stub the final row's secondary button opens. */
  followOnStub?: PrototypeErrorStub;
}

export const PROTOTYPE_ERROR_SCENARIO_IDS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
] as const;

export type PrototypeErrorScenarioId =
  (typeof PROTOTYPE_ERROR_SCENARIO_IDS)[number];

const RETRY_TITLE = 'We need a bit more info';
const FINAL_TITLE = 'We couldn’t verify your identity';
/** Shorter so the Predictions card title fits on one line. */
const FINAL_CARD_TITLE = 'We couldn’t verify you';
const NOT_NOW = 'Not now';

const FINAL_CODES = [
  'sanctions',
  'compliance',
  'age_restricted',
  'region_restricted',
  'duplicate',
  'uniqueness_claimed',
  'document_forgery',
  'replay',
  'other',
  'consumer_rejected',
  'sharing_not_allowed',
] as const;
const FINAL_BODY = 'We can’t offer this service to you right now.';

export const PROTOTYPE_ERROR_SCENARIOS: Record<
  PrototypeErrorScenarioId,
  PrototypeErrorScenario
> = {
  '01': {
    id: '01',
    title: 'Retry · ID problems',
    tone: 'amber',
    boardNode: '86:2540',
    codes: [
      {
        code: 'document_invalid',
        body: 'We couldn’t use that ID. Try a different government-issued ID.',
      },
      {
        code: 'document_expired',
        body: 'Your ID has expired. Upload one that’s still valid.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'We couldn’t use your ID. Try again with a valid government-issued ID.',
      action: 'Try again',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Try again',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), ID part',
        code: 'document_invalid',
      },
    ],
  },
  '02': {
    id: '02',
    title: 'Retry · Selfie problems',
    tone: 'amber',
    boardNode: '86:2622',
    codes: [
      {
        code: 'selfie_mismatch',
        body: 'Your selfie didn’t match your ID. Retake it in good light, facing the camera.',
      },
      {
        code: 'liveness_failed',
        body: 'We couldn’t confirm your selfie. Retake it without glasses, hats, or filters.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'We couldn’t confirm your selfie. Retake it to finish verifying.',
      action: 'Retake selfie',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Try again',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), selfie part',
        code: 'selfie_mismatch',
      },
    ],
  },
  '03': {
    id: '03',
    title: 'Retry · Details problems',
    tone: 'amber',
    boardNode: '86:2704',
    codes: [
      {
        code: 'data_mismatch',
        body: 'Some details don’t match your ID. Check them and try again.',
      },
      {
        code: 'match_failed',
        body: 'We couldn’t match your details. Check them and try again.',
      },
      {
        code: 'match_id_failed',
        body: 'Check that your name and date of birth match your ID.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Some of your details don’t match your ID. Check them and try again.',
      action: 'Check details',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Check details',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      { title: 'Stub: KP17 Your details (Sumsub)', code: 'data_mismatch' },
    ],
  },
  '04': {
    id: '04',
    title: 'Final, generic (V1)',
    tone: 'red',
    boardNode: '86:2786',
    codes: FINAL_CODES.map((code) => ({ code, body: FINAL_BODY })),
    card: {
      title: FINAL_CARD_TITLE,
      body: FINAL_BODY,
    },
    screen: {
      title: FINAL_TITLE,
      primary: 'Done',
      secondary: 'Contact support',
      secondaryAction: 'followOnStub',
    },
    primaryAction: 'leave',
    stubs: [],
    followOnStub: {
      title: 'Stub: Contact support (follow-on, not V1)',
      code: 'sanctions',
    },
  },
  '05': {
    id: '05',
    title: 'Step-up · Enhanced checks',
    tone: 'neutral',
    boardNode: '86:2882',
    codes: [
      {
        code: 'edd_required',
        body: 'Answer a few questions about your finances to keep using your account.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Answer a few questions to keep using your account.',
      action: 'Continue',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Continue',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stepUpThenStubs',
    stubs: [
      {
        title: 'Stub: KP24 ID and selfie (Level 2 step-up, Sumsub)',
        code: 'edd_required',
      },
    ],
  },
  '06': {
    id: '06',
    title: 'One more step · ID or selfie',
    tone: 'neutral',
    boardNode: '86:2964',
    codes: [
      {
        code: 'document_required',
        body: 'Upload a photo of your government-issued ID.',
      },
      {
        code: 'selfie_required',
        body: 'Take a quick selfie so we can match you to your ID.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'One more step to finish verifying.',
      action: 'Continue',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Continue',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), the missing part',
        code: 'document_required',
      },
    ],
  },
  '07': {
    id: '07',
    title: 'One more step · Proof of address',
    tone: 'neutral',
    boardNode: '86:3046',
    codes: [
      {
        code: 'poa_required',
        body: 'Upload a proof of address, like a utility bill or bank statement from the last 3 months.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Add a proof of address to finish verifying.',
      action: 'Upload document',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Upload document',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: Proof of address upload (Sumsub, not designed yet)',
        code: 'poa_required',
      },
    ],
  },
  '08': {
    id: '08',
    title: 'Fix what you sent · Documents',
    tone: 'amber',
    boardNode: '86:3128',
    codes: [
      {
        code: 'document_resubmit',
        body: 'Retake the photo of your ID. Make sure all four corners show and the text is clear.',
      },
      {
        code: 'selfie_resubmit',
        body: 'Retake your selfie in good light, facing the camera.',
      },
      {
        code: 'poa_resubmit',
        body: 'Upload a different proof of address that shows your full name and address.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Something you sent needs another look.',
      action: 'Try again',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Try again',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), matching part',
        code: 'document_resubmit',
      },
    ],
  },
  '09': {
    id: '09',
    title: 'Fix what you sent · Details',
    tone: 'amber',
    boardNode: '86:3210',
    codes: [
      {
        code: 'invalid_phone',
        body: 'Check your phone number and try again.',
      },
      {
        code: 'invalid_address',
        body: 'Check your address and try again.',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Some of your details need a check.',
      action: 'Check details',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Check details',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      { title: 'Stub: KP17 Your details (Sumsub)', code: 'invalid_phone' },
    ],
  },
  '10': {
    id: '10',
    title: 'Retry · Other',
    tone: 'amber',
    boardNode: '86:3292',
    codes: [
      { code: 'other', body: 'Something needs another look. Try again.' },
    ],
    card: {
      title: RETRY_TITLE,
      body: 'Something needs another look.',
      action: 'Try again',
    },
    screen: {
      title: RETRY_TITLE,
      primary: 'Try again',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      {
        title: 'Stub: KP17 Your details (start of Sumsub)',
        code: 'other',
      },
    ],
  },
  '11': {
    id: '11',
    title: 'Multi-item · ID and selfie',
    tone: 'amber',
    boardNode: '86:3374',
    codes: [
      {
        code: 'document_resubmit',
        body: 'Retake the photo of your ID: all four corners, clear text',
      },
      {
        code: 'selfie_resubmit',
        body: 'Retake your selfie: good light, facing the camera',
      },
    ],
    card: {
      title: RETRY_TITLE,
      body: '2 things need another look.',
      action: 'Fix them',
    },
    screen: {
      title: RETRY_TITLE,
      checklist: [
        {
          title: 'Retake the photo of your ID',
          description: 'All four corners, clear text',
          code: 'document_resubmit',
        },
        {
          title: 'Retake your selfie',
          description: 'Good light, facing the camera',
          code: 'selfie_resubmit',
        },
      ],
      primary: 'Start',
      secondary: NOT_NOW,
      secondaryAction: 'leave',
    },
    primaryAction: 'stubs',
    stubs: [
      { title: 'Stub: KP21 ID (Sumsub)', code: 'document_resubmit' },
      { title: 'Stub: KP21 Selfie (Sumsub)', code: 'selfie_resubmit' },
    ],
  },
};

/**
 * The picker row's small text: every code the row covers.
 *
 * @param id - The board row.
 * @returns The codes, comma separated.
 */
export const getPrototypeErrorCodesLabel = (
  id: PrototypeErrorScenarioId,
): string =>
  PROTOTYPE_ERROR_SCENARIOS[id].codes.map(({ code }) => code).join(', ');

/**
 * The screen's body line: the row's first code's recovery line. The
 * checklist row has none (its items are the body).
 *
 * @param id - The board row.
 * @returns The body line, or undefined for the checklist variant.
 */
export const getPrototypeErrorScreenBody = (
  id: PrototypeErrorScenarioId,
): string | undefined => {
  const scenario = PROTOTYPE_ERROR_SCENARIOS[id];
  return scenario.screen.checklist ? undefined : scenario.codes[0].body;
};

/** Which stub list a stub route reads from. */
export type PrototypeErrorStubChain = 'primary' | 'followOn';

/**
 * The stub at a step of a row's chain, and whether another follows it.
 *
 * @param id - The board row.
 * @param chain - The primary CTA's chain, or the final row's follow-on.
 * @param index - The step in the chain.
 * @returns The stub and whether there is a next one, or undefined.
 */
export const getPrototypeErrorStub = (
  id: PrototypeErrorScenarioId,
  chain: PrototypeErrorStubChain,
  index: number,
): { stub: PrototypeErrorStub; hasNext: boolean } | undefined => {
  const scenario = PROTOTYPE_ERROR_SCENARIOS[id];
  const stubs =
    chain === 'followOn'
      ? scenario.followOnStub
        ? [scenario.followOnStub]
        : []
      : scenario.stubs;
  const stub = stubs[index];
  return stub ? { stub, hasNext: index + 1 < stubs.length } : undefined;
};

/**
 * The stub's line naming the code that led there.
 *
 * @param id - The board row.
 * @param stub - The stub.
 * @returns The line.
 */
export const getPrototypeErrorStubLine = (
  id: PrototypeErrorScenarioId,
  stub: PrototypeErrorStub,
): string => `[PROTO] Reached from error row ${id}, code ${stub.code}.`;

/** The art a row's card and screen share. */
export type PrototypeErrorArt = 'idScan' | 'cantVerify';

/**
 * The art for a row: the get-started card's ID scan for every step-up and
 * try-again row, so they read as a next step, and the red X only on the
 * final row. The card and the screen it opens use the same art.
 *
 * @param id - The board row.
 * @returns Which art to show.
 */
export const getPrototypeErrorArt = (
  id: PrototypeErrorScenarioId,
): PrototypeErrorArt =>
  PROTOTYPE_ERROR_SCENARIOS[id].tone === 'red' ? 'cantVerify' : 'idScan';
