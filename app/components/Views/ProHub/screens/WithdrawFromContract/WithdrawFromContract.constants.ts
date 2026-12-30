export interface WithdrawReasonOption {
  id: string;
  labelKey: string;
}

export const WITHDRAW_REASONS: readonly WithdrawReasonOption[] = [
  {
    id: 'changed_mind',
    labelKey: 'pro_hub.withdraw_from_contract.reason_changed_mind',
  },
  {
    id: 'cost',
    labelKey: 'pro_hub.withdraw_from_contract.reason_cost',
  },
  {
    id: 'benefits',
    labelKey: 'pro_hub.withdraw_from_contract.reason_benefits',
  },
  {
    id: 'didnt_work',
    labelKey: 'pro_hub.withdraw_from_contract.reason_didnt_work',
  },
  {
    id: 'mistake',
    labelKey: 'pro_hub.withdraw_from_contract.reason_mistake',
  },
  {
    id: 'other',
    labelKey: 'pro_hub.withdraw_from_contract.reason_other',
  },
];
