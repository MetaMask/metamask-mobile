// PROTOTYPE-DO-NOT-MERGE
/**
 * The KYC error scenarios from the SLE-25 failure-reasons board (Figma file
 * 6QSgmsL8pDFWqNd7of3cKr, board 77:497, v4), with Ali Forrest's copy
 * (3 Dec 2026), mapped to how idOS reports results (George, 3 Dec):
 *
 * Fixable problems come back as status `retry` with a `retry_reason`. Only
 * those 10 reasons drive the step-up (neutral) and fix-it (amber) entries,
 * rows 05 to 11. A user gets about 3 retries (to be confirmed).
 *
 * `rejected` is final: the user can't fix it, only support or a Kalshi
 * person can. Failure codes only arrive once the retries are used up, so
 * every failure code maps to the one final entry, row 04, which never names
 * the reason.
 *
 * Board rows 01 to 03 (document_invalid, document_expired, selfie_mismatch,
 * liveness_failed, data_mismatch, match_failed, match_id_failed) were amber
 * retry rows driven by failure codes; they are gone and those codes are part
 * of row 04. Entries keep their board numbers; where Ali gives different copy
 * per code (rows 06, 08 and 09) the row is split into one entry per code
 * (06a, 06b, ...).
 *
 * Copy rules (Ali): "face scan", never "selfie", in anything a user reads
 * (stub titles and dev labels keep the code names); sentence case; periods
 * only on full-sentence body text.
 */

/** Board tones: neutral (!) step-up and one more step, amber (!) fix it, red X final. */
export type PrototypeErrorTone = 'neutral' | 'amber' | 'red';

/** A stand-in for a view the error flow leads to but the prototype doesn't build. */
export interface PrototypeErrorStub {
  /** Names the destination, e.g. "Stub: KP21 ID and selfie (Sumsub)". */
  title: string;
  /** The code that leads here. */
  code: string;
}

/** A checklist row on the multi-item screen. */
export interface PrototypeErrorChecklistItem {
  code: string;
  title: string;
  /** Some rows have no helper line (invalid_phone). */
  description?: string;
}

/** A push notification. Never names the reason (it shows on the lock screen). */
export interface PrototypeErrorPush {
  title: string;
  body: string;
}

export interface PrototypeErrorScenario {
  /** The picker entry: the board row, plus a letter where it's split by code. */
  id: PrototypeErrorScenarioId;
  /** Dev label in the picker. May use code names. */
  title: string;
  tone: PrototypeErrorTone;
  /** The codes the entry covers. */
  codes: readonly string[];
  /** The Figma lane node for the row on the board. */
  boardNode: string;
  card: {
    title: string;
    /**
     * The card body. `{{count}}` is replaced with the number of checklist
     * items (row 11).
     */
    body: string;
    /** No CTA on the final row (dismiss only). */
    action?: string;
  };
  /**
   * The error screen the card opens. None when the card opens the real
   * step-up page directly (row 05), so the ask isn't shown twice.
   */
  screen?: {
    title: string;
    /**
     * The line under the title: the recovery line, or the checklist's
     * optional intro.
     */
    body: string;
    /** The checklist variant (row 11) lists items under the body. */
    checklist?: readonly PrototypeErrorChecklistItem[];
    primary: string;
    /** Leaves the flow. The final row has none. */
    secondary?: string;
  };
  /**
   * The card opens the real KP23 step-up page instead of an error screen; its
   * Continue then walks the stubs (row 05).
   */
  opensStepUp?: boolean;
  /**
   * Where the screen's primary CTA (or the step-up page's Continue) goes: a
   * chain of stubs walked in order (the last one closes to Predictions), or
   * straight back to Predictions (final row's Got it).
   */
  primaryAction: 'stubs' | 'leave';
  stubs: readonly PrototypeErrorStub[];
}

/** Picker order: the retry entries, then the final one. */
export const PROTOTYPE_ERROR_SCENARIO_IDS = [
  '05',
  '06a',
  '06b',
  '06c',
  '07',
  '08a',
  '08b',
  '08c',
  '09a',
  '09b',
  '10',
  '11',
  '04',
] as const;

export type PrototypeErrorScenarioId =
  (typeof PROTOTYPE_ERROR_SCENARIO_IDS)[number];

/**
 * Titles by tone (Ali): neutral for the four *_required step-ups, amber for
 * the *_resubmit codes, invalid_phone, invalid_address and other.
 */
const NEUTRAL_TITLE = 'One more step to verify';
const AMBER_TITLE = 'Let’s fix a few details';
const FINAL_TITLE = 'We can’t verify your identity';
/**
 * Departure from Ali's spec: the card title has to fit on one line (Connor),
 * so the card says "We can't verify you" and the screen keeps the full title.
 */
const FINAL_CARD_TITLE = 'We can’t verify you';
const FINAL_BODY = 'You can’t use this feature right now.';

const NOT_NOW = 'Not now';
const CONTINUE = 'Continue';
const TRY_AGAIN = 'Try again';
const REDO_FACE_SCAN = 'Redo face scan';
const CHECK_DETAILS = 'Check details';
const UPLOAD_DOCUMENT = 'Upload document';

/** Push copy per tone, plus pending. Stored for reference, not rendered. */
export const PROTOTYPE_ERROR_PUSH_COPY: Record<
  PrototypeErrorTone | 'pending',
  PrototypeErrorPush
> = {
  neutral: {
    title: 'One more step to verify',
    body: 'Open MetaMask to finish verifying.',
  },
  amber: {
    title: 'Let’s fix a few details',
    body: 'Open MetaMask to fix them.',
  },
  red: {
    title: 'Verification update',
    body: 'Open MetaMask to see your verification status.',
  },
  // Only if checks run in the background.
  pending: {
    title: 'Verifying your details',
    body: 'We’ll let you know when it’s done.',
  },
};

/**
 * Checklist rows per retry reason (Ali). Row 11 uses two of them; the rest
 * are kept so the copy lives in one place. EDD and "other" are left out
 * (assumed never combined with other fixes).
 *
 * Ali's lines for document_invalid, document_expired, selfie_mismatch,
 * liveness_failed, data_mismatch and match_id_failed are dropped: those are
 * failure codes, which are final and never shown to the user as a reason.
 */
export const PROTOTYPE_ERROR_CHECKLIST_COPY: Record<
  string,
  Omit<PrototypeErrorChecklistItem, 'code'>
> = {
  document_required: {
    title: 'Add a photo of your ID',
    description: 'Use a government-issued ID.',
  },
  document_resubmit: {
    title: 'Retake your ID photo',
    description: 'Show all four corners in good light.',
  },
  selfie_required: {
    title: 'Complete a face scan',
    description: 'We’ll match it to your ID.',
  },
  selfie_resubmit: {
    title: 'Redo your face scan',
    description: 'Face the camera in good light, without a hat or sunglasses.',
  },
  invalid_phone: { title: 'Check your phone number' },
  invalid_address: {
    title: 'Check your home address',
    description: 'It needs to match your proof of address.',
  },
  poa_required: {
    title: 'Upload proof of address',
    description: 'Use a recent bank statement or utility bill.',
  },
  poa_resubmit: {
    title: 'Upload a new proof of address',
    description: 'Show your full name and home address.',
  },
};

const checklistItem = (code: string): PrototypeErrorChecklistItem => ({
  code,
  ...PROTOTYPE_ERROR_CHECKLIST_COPY[code],
});

/** Every failure code: all final, all row 04, none shown to the user. */
const FINAL_CODES = [
  'document_invalid',
  'document_expired',
  'selfie_mismatch',
  'liveness_failed',
  'data_mismatch',
  'match_failed',
  'match_id_failed',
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

/**
 * A single-code-copy entry: the card body is also the screen's line, and the
 * card's button is the screen's primary.
 */
const entry = ({
  id,
  title,
  tone,
  codes,
  boardNode,
  body,
  action,
  opensStepUp = false,
  stubs,
}: {
  id: PrototypeErrorScenarioId;
  title: string;
  tone: 'neutral' | 'amber';
  codes: readonly string[];
  boardNode: string;
  body: string;
  action: string;
  opensStepUp?: boolean;
  stubs: readonly PrototypeErrorStub[];
}): PrototypeErrorScenario => {
  const toneTitle = tone === 'neutral' ? NEUTRAL_TITLE : AMBER_TITLE;
  return {
    id,
    title,
    tone,
    codes,
    boardNode,
    card: { title: toneTitle, body, action },
    ...(opensStepUp
      ? { opensStepUp: true }
      : {
          screen: {
            title: toneTitle,
            body,
            primary: action,
            secondary: NOT_NOW,
          },
        }),
    primaryAction: 'stubs',
    stubs,
  };
};

const ROW_11_CHECKLIST = [
  checklistItem('document_resubmit'),
  checklistItem('selfie_resubmit'),
];

export const PROTOTYPE_ERROR_SCENARIOS: Record<
  PrototypeErrorScenarioId,
  PrototypeErrorScenario
> = {
  '04': {
    id: '04',
    title: 'Final · Rejected, any failure code',
    tone: 'red',
    codes: FINAL_CODES,
    boardNode: '86:2786',
    card: { title: FINAL_CARD_TITLE, body: FINAL_BODY },
    // Open question: George says support (or a Kalshi person) is the only
    // way out of a rejection, but Ali's spec drops Contact support until a
    // support route exists. Got it only, for now.
    screen: { title: FINAL_TITLE, body: FINAL_BODY, primary: 'Got it' },
    primaryAction: 'leave',
    stubs: [],
  },
  '05': entry({
    id: '05',
    title: 'Step-up · Enhanced checks',
    tone: 'neutral',
    codes: ['edd_required'],
    boardNode: '86:2882',
    body: 'Answer a few more questions to keep using your account.',
    action: CONTINUE,
    // The card goes straight to the real step-up page, then its stub: an
    // error screen first would ask the same thing twice.
    opensStepUp: true,
    stubs: [
      {
        title: 'Stub: KP24 ID and selfie (Level 2 step-up, Sumsub)',
        code: 'edd_required',
      },
    ],
  }),
  '06a': entry({
    id: '06a',
    title: 'One more step · ID',
    tone: 'neutral',
    codes: ['document_required'],
    boardNode: '86:2964',
    body: 'Upload a photo of your ID to finish verifying.',
    action: CONTINUE,
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), ID part',
        code: 'document_required',
      },
    ],
  }),
  '06b': entry({
    id: '06b',
    title: 'One more step · Face scan',
    tone: 'neutral',
    codes: ['selfie_required'],
    boardNode: '86:2964',
    body: 'Complete a face scan to finish verifying.',
    action: CONTINUE,
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), selfie part',
        code: 'selfie_required',
      },
    ],
  }),
  '06c': entry({
    id: '06c',
    title: 'One more step · ID or face scan (fallback)',
    tone: 'neutral',
    codes: ['document_required', 'selfie_required'],
    boardNode: '86:2964',
    body: 'Add your ID or complete a face scan to finish verifying.',
    action: CONTINUE,
    stubs: [
      {
        title: 'Stub: KP21 ID and selfie (Sumsub), the missing part',
        code: 'document_required',
      },
    ],
  }),
  '07': entry({
    id: '07',
    title: 'One more step · Proof of address',
    tone: 'neutral',
    codes: ['poa_required'],
    boardNode: '86:3046',
    body: 'Upload proof of address to finish verifying.',
    action: UPLOAD_DOCUMENT,
    stubs: [
      {
        title: 'Stub: Proof of address upload (Sumsub, not designed yet)',
        code: 'poa_required',
      },
    ],
  }),
  '08a': entry({
    id: '08a',
    title: 'Fix what you sent · ID photo',
    tone: 'amber',
    codes: ['document_resubmit'],
    boardNode: '86:3128',
    body: 'Retake the photo of your ID to finish verifying.',
    action: TRY_AGAIN,
    stubs: [{ title: 'Stub: KP21 ID (Sumsub)', code: 'document_resubmit' }],
  }),
  '08b': entry({
    id: '08b',
    title: 'Fix what you sent · Face scan',
    tone: 'amber',
    codes: ['selfie_resubmit'],
    boardNode: '86:3128',
    body: 'Redo your face scan to finish verifying.',
    action: REDO_FACE_SCAN,
    stubs: [{ title: 'Stub: KP21 Selfie (Sumsub)', code: 'selfie_resubmit' }],
  }),
  '08c': entry({
    id: '08c',
    title: 'Fix what you sent · Proof of address',
    tone: 'amber',
    codes: ['poa_resubmit'],
    boardNode: '86:3128',
    body: 'Upload a new proof of address to finish verifying.',
    action: UPLOAD_DOCUMENT,
    stubs: [
      {
        title: 'Stub: Proof of address upload (Sumsub, not designed yet)',
        code: 'poa_resubmit',
      },
    ],
  }),
  '09a': entry({
    id: '09a',
    title: 'Fix what you sent · Phone',
    tone: 'amber',
    codes: ['invalid_phone'],
    boardNode: '86:3210',
    body: 'Check your phone number to finish verifying.',
    action: CHECK_DETAILS,
    stubs: [
      { title: 'Stub: KP17 Your details (Sumsub)', code: 'invalid_phone' },
    ],
  }),
  '09b': entry({
    id: '09b',
    title: 'Fix what you sent · Address',
    tone: 'amber',
    codes: ['invalid_address'],
    boardNode: '86:3210',
    body: 'Check your home address to finish verifying.',
    action: CHECK_DETAILS,
    stubs: [
      { title: 'Stub: KP17 Your details (Sumsub)', code: 'invalid_address' },
    ],
  }),
  '10': entry({
    id: '10',
    title: 'Retry · Other',
    tone: 'amber',
    codes: ['other'],
    boardNode: '86:3292',
    body: 'Something didn’t go through. Start verification again.',
    action: TRY_AGAIN,
    stubs: [
      { title: 'Stub: KP17 Your details (start of Sumsub)', code: 'other' },
    ],
  }),
  '11': {
    id: '11',
    title: 'Multi-item · ID and selfie',
    tone: 'amber',
    codes: ['document_resubmit', 'selfie_resubmit'],
    boardNode: '86:3374',
    card: {
      title: AMBER_TITLE,
      body: '{{count}} things need another look.',
      action: CONTINUE,
    },
    screen: {
      // Ali: "A few more steps to verify" only if every item is a step-up.
      title: AMBER_TITLE,
      body: 'Fix these to finish verifying.',
      checklist: ROW_11_CHECKLIST,
      primary: CONTINUE,
      secondary: NOT_NOW,
    },
    primaryAction: 'stubs',
    stubs: [
      { title: 'Stub: KP21 ID (Sumsub)', code: 'document_resubmit' },
      { title: 'Stub: KP21 Selfie (Sumsub)', code: 'selfie_resubmit' },
    ],
  },
};

/**
 * Whether an id is a current picker entry. The runtime keeps the picked id in
 * memory, so after a hot reload that renames entries it can hold a stale one.
 *
 * @param id - The stored id.
 * @returns True for an entry in PROTOTYPE_ERROR_SCENARIOS.
 */
export const isPrototypeErrorScenarioId = (
  id: string | null | undefined,
): id is PrototypeErrorScenarioId =>
  typeof id === 'string' &&
  Object.prototype.hasOwnProperty.call(PROTOTYPE_ERROR_SCENARIOS, id);

/**
 * The picker row's small text: every code the entry covers.
 *
 * @param id - The picker entry.
 * @returns The codes, comma separated.
 */
export const getPrototypeErrorCodesLabel = (
  id: PrototypeErrorScenarioId,
): string => PROTOTYPE_ERROR_SCENARIOS[id].codes.join(', ');

/**
 * The card's body, with `{{count}}` filled in from the checklist.
 *
 * @param id - The picker entry.
 * @returns The body.
 */
export const getPrototypeErrorCardBody = (
  id: PrototypeErrorScenarioId,
): string => {
  const { card, screen } = PROTOTYPE_ERROR_SCENARIOS[id];
  return card.body.replace('{{count}}', String(screen?.checklist?.length ?? 0));
};

/**
 * The line under the screen's title.
 *
 * @param id - The picker entry.
 * @returns The body line, or undefined when the entry has no error screen.
 */
export const getPrototypeErrorScreenBody = (
  id: PrototypeErrorScenarioId,
): string | undefined => PROTOTYPE_ERROR_SCENARIOS[id].screen?.body;

/**
 * The push notification the entry would send (by tone). Not rendered.
 *
 * @param id - The picker entry.
 * @returns The push copy.
 */
export const getPrototypeErrorPush = (
  id: PrototypeErrorScenarioId,
): PrototypeErrorPush =>
  PROTOTYPE_ERROR_PUSH_COPY[PROTOTYPE_ERROR_SCENARIOS[id].tone];

/**
 * The stub at a step of an entry's primary chain, and whether another
 * follows it.
 *
 * @param id - The picker entry.
 * @param index - The step in the chain.
 * @returns The stub and whether there is a next one, or undefined.
 */
export const getPrototypeErrorStub = (
  id: PrototypeErrorScenarioId,
  index: number,
): { stub: PrototypeErrorStub; hasNext: boolean } | undefined => {
  const { stubs } = PROTOTYPE_ERROR_SCENARIOS[id];
  const stub = stubs[index];
  return stub ? { stub, hasNext: index + 1 < stubs.length } : undefined;
};

/**
 * The stub's line naming the code that led there.
 *
 * @param id - The picker entry.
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
 * The art for an entry: the get-started card's ID scan for every step-up and
 * try-again entry, so they read as a next step, and the red X only on the
 * final row. The card and the screen it opens use the same art.
 *
 * @param id - The picker entry.
 * @returns Which art to show.
 */
export const getPrototypeErrorArt = (
  id: PrototypeErrorScenarioId,
): PrototypeErrorArt =>
  PROTOTYPE_ERROR_SCENARIOS[id].tone === 'red' ? 'cantVerify' : 'idScan';
