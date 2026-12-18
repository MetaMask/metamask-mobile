export interface CopyTradeIntentOrigin {
  kind: 'comment';
  id: string;
}

export type CopyTradeExecution =
  | { product: 'swaps'; quoteId: string; oid?: never }
  | { product: 'perps'; oid: string; quoteId?: never };

export interface CreateCopyTradeIntentOptions {
  origin: CopyTradeIntentOrigin;
  copierAccount: { caip10: string };
  execution: CopyTradeExecution;
}

export interface CopyTradeAccount {
  profileId: string;
  caip10: string;
}

export interface CopyTradePayoutEligibility {
  status: 'payable' | 'non_payable';
  reason:
    | 'comment_source'
    | 'source_account_unavailable'
    | 'source_insider_flagged'
    | 'unknown_reason';
}

export interface CopyTradeIntentResponse {
  id: string;
  origin: CopyTradeIntentOrigin;
  copierAccount: CopyTradeAccount;
  sourceAccount: CopyTradeAccount | null;
  execution: CopyTradeExecution;
  payoutEligibility: CopyTradePayoutEligibility;
  createdAt: string;
}
