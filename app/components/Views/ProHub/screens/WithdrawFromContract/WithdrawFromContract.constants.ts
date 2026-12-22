import {
  CANCELLATION_REASONS,
  type CancellationReasonCode,
} from '@metamask/subscription-controller';

export interface WithdrawReasonOption {
  id: CancellationReasonCode;
  labelKey: string;
}

/** Display order of the withdrawal reasons. "Other" stays last. */
export const WITHDRAW_REASONS: readonly WithdrawReasonOption[] = [
  {
    id: CANCELLATION_REASONS.CHANGED_MIND,
    labelKey: 'pro_hub.withdraw_from_contract.reason_changed_mind',
  },
  {
    id: CANCELLATION_REASONS.TOO_EXPENSIVE,
    labelKey: 'pro_hub.withdraw_from_contract.reason_cost',
  },
  {
    id: CANCELLATION_REASONS.BENEFITS_NOT_AS_EXPECTED,
    labelKey: 'pro_hub.withdraw_from_contract.reason_benefits',
  },
  {
    id: CANCELLATION_REASONS.SOMETHING_DID_NOT_WORK,
    labelKey: 'pro_hub.withdraw_from_contract.reason_didnt_work',
  },
  {
    id: CANCELLATION_REASONS.SUBSCRIBED_BY_MISTAKE,
    labelKey: 'pro_hub.withdraw_from_contract.reason_mistake',
  },
  {
    id: CANCELLATION_REASONS.OTHER,
    labelKey: 'pro_hub.withdraw_from_contract.reason_other',
  },
];

/** Refund IDs of this length or shorter are shown in full. */
export const REFUND_REFERENCE_FULL_MAX_LENGTH = 12;
export const REFUND_REFERENCE_VISIBLE_CHARS = 4;
