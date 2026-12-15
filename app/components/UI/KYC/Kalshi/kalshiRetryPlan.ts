/**
 * What a Kalshi retry asks the user to redo, grouped by the kind of thing to
 * do. Every group reopens SumSub; the relay resets only the steps to redo.
 */
export type KalshiRetryGroup = 'identity' | 'selfie' | 'details' | 'other';

/** A field Kalshi refused, from an `invalid_*` retry reason. */
export type KalshiRetryField = 'address' | 'ssn' | 'name' | 'date_of_birth';

/** The screen (and banner) a retry shows. */
export type KalshiRetryScreen =
  | 'identity'
  | 'selfie'
  | 'details'
  | 'generic'
  | 'list';

export interface KalshiRetryPlan {
  /** `edd_required` came with the reasons: an approved user is re-checked. */
  isStepUp: boolean;
  screen: KalshiRetryScreen;
  /** The groups left after collapsing, in display order. */
  groups: KalshiRetryGroup[];
  /** An ID or selfie was refused, so the copy says "again". */
  isResubmit: boolean;
  /** The refused fields, in display order, when `details` is a group. */
  fields: KalshiRetryField[];
}

const GROUP_BY_REASON = new Map<string, KalshiRetryGroup>([
  ['document_required', 'identity'],
  ['document_resubmit', 'identity'],
  ['selfie_required', 'selfie'],
  ['selfie_resubmit', 'selfie'],
  ['invalid_address', 'details'],
  ['invalid_ssn', 'details'],
  ['invalid_name', 'details'],
  ['invalid_date_of_birth', 'details'],
]);

const FIELD_BY_REASON = new Map<string, KalshiRetryField>([
  ['invalid_address', 'address'],
  ['invalid_ssn', 'ssn'],
  ['invalid_name', 'name'],
  ['invalid_date_of_birth', 'date_of_birth'],
]);

const RESUBMIT_REASONS = new Set(['document_resubmit', 'selfie_resubmit']);

const GROUP_ORDER: readonly KalshiRetryGroup[] = [
  'identity',
  'selfie',
  'details',
  'other',
];

const FIELD_ORDER: readonly KalshiRetryField[] = [
  'address',
  'ssn',
  'name',
  'date_of_birth',
];

/**
 * Collapses the retry reasons kyc-api reports into one of five screens.
 *
 * - `edd_required` is never an item: it marks a step-up (`isStepUp`).
 * - The ID check already takes a selfie, so `identity` drops `selfie`.
 * - Unknown reasons, and reasons other vendors use (`poa_*`,
 * `invalid_phone`), are `other`, which is dropped next to anything specific.
 * - No group is `generic`, one group is its own screen, more is `list`.
 *
 * @param reasons - Retry reasons from the onboarding controller.
 * @returns The screen to show and what it names.
 */
export function planKalshiRetry(
  reasons?: readonly string[] | null,
): KalshiRetryPlan {
  const unique = new Set(reasons ?? []);
  const isStepUp = unique.delete('edd_required');
  const groups = new Set<KalshiRetryGroup>();
  const fields = new Set<KalshiRetryField>();
  let isResubmit = false;

  for (const reason of unique) {
    groups.add(GROUP_BY_REASON.get(reason) ?? 'other');
    const field = FIELD_BY_REASON.get(reason);
    if (field) {
      fields.add(field);
    }
    isResubmit ||= RESUBMIT_REASONS.has(reason);
  }
  if (groups.has('identity')) {
    groups.delete('selfie');
  }
  if (groups.size > 1) {
    groups.delete('other');
  }

  const ordered = GROUP_ORDER.filter((group) => groups.has(group));
  const [first] = ordered;
  let screen: KalshiRetryScreen;
  if (ordered.length > 1) {
    screen = 'list';
  } else if (first === undefined || first === 'other') {
    screen = 'generic';
  } else {
    screen = first;
  }

  return {
    isStepUp,
    screen,
    groups: ordered,
    isResubmit,
    fields: FIELD_ORDER.filter((field) => fields.has(field)),
  };
}
