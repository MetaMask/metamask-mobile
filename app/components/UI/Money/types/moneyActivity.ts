import type { TransactionMeta } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import type { CardTransaction } from '../../../../core/Engine/controllers/card-controller/provider-types';
import type { CardCashbackClaim } from '../../../../core/Engine/controllers/card-controller/types';
import type { MockWithdrawal } from '../Views/MoneyBankWithdraw/mockBankWithdraw';

export type AccountsApiDisplayAmount =
  | {
      type: 'historical' | 'approximate';
      /** Raw, minimal-unit mUSD amount. */
      value: string;
      decimals: number;
    }
  | { type: 'pending' | 'unavailable' };

/**
 * Card spends and musdback from the accounts API
 * These aren't created in this client, so they never reach the
 * local `TransactionController` — they come from the MetaMask Accounts API.
 */
interface AccountsApiSettlement {
  /** On-chain tx hash. Stable identity for the activity row. */
  hash: Hex;
  /** Settlement time, epoch ms (parsed from the API's ISO timestamp). */
  time: number;
  chainId: Hex;
  blockNumber?: number;
  /** The settlement token. */
  token: {
    address: Hex;
    symbol: string;
    decimals: number;
  };
  /** Raw, minimal-unit amount of the settlement transfer. */
  amount: string;
  displayAmount?: AccountsApiDisplayAmount;
}

export type AccountsApiActivity =
  | (AccountsApiSettlement & {
      kind: 'card';
      paidTo: Hex;
    })
  | (AccountsApiSettlement & {
      kind: 'cashback';
      receivedFrom: Hex;
    })
  | (AccountsApiSettlement & {
      kind: 'refund';
      receivedFrom: Hex;
    })
  | (AccountsApiSettlement & {
      kind: 'subscription';
      paidTo: Hex;
    })
  | (AccountsApiSettlement & {
      kind: 'subscription_refund';
      receivedFrom: Hex;
    })
  | (AccountsApiSettlement & {
      /** VBA / Iron (or QA test-wallet) mUSD credit to the Money Account. */
      kind: 'bank_transfer';
      receivedFrom: Hex;
      /**
       * Money Account API transfer status. Only `confirmed` transfers with an
       * on-chain hash become completed API activity; in-flight and errored
       * transfers stay NeoBank rows.
       */
      status: 'confirmed';
    });

/**
 * Off-chain VBA / NeoBank autoramp deposit (PIX → mUSD), before or without an
 * Accounts-API on-chain settlement row. Status is MoonPay `transaction_status`.
 */
export interface NeobankBankTransferActivity {
  id: string;
  autorampId: string;
  /** MoonPay status: Pending, Completed, Failed, Cancelled, … */
  status: string;
  time: number;
  /** Source fiat decimal string when present (BRL). */
  sourceAmount?: string;
  /** Destination mUSD decimal string when present. */
  destinationAmount?: string;
  /** On-chain payout hash when MoonPay has one (used to dedupe vs Accounts API). */
  transactionHash?: Hex;
}

/**
 * Bank microdeposit: a small test credit a bank sends to verify a linked
 * account. It never settles on-chain — the bank later pulls the total back
 * with one debit that our providers do not report — so the row exists only
 * to explain a credit the user sees on their bank statement.
 */
export interface MicrodepositActivity {
  /**
   * Synthetic identity. MoonPay's microdeposit payload has no id, so this is
   * built from the fields that identify the credit.
   */
  id: string;
  /** Decimal fiat amount, exactly as MoonPay sends it. */
  amount: string;
  currencyCode: string;
  /** Sending bank or account name when MoonPay reports one. */
  counterpartyName?: string;
  /** Epoch ms parsed from MoonPay's `created_at`. */
  time: number;
}

/**
 * One row in the Money activity list, tagged by source.
 **/
export type MoneyActivityItem =
  | { kind: 'onchain'; id: string; time: number; tx: TransactionMeta }
  | { kind: 'accountsApi'; id: string; time: number; tx: AccountsApiActivity }
  | { kind: 'cardProvider'; id: string; time: number; tx: CardTransaction }
  | {
      kind: 'neobank';
      id: string;
      time: number;
      tx: NeobankBankTransferActivity;
    }
  | {
      kind: 'microdeposit';
      id: string;
      time: number;
      tx: MicrodepositActivity;
    }
  | {
      kind: 'cashbackClaim';
      id: string;
      time: number;
      claim: CardCashbackClaim;
    }
  /** DESIGN PROTOTYPE: mocked VBA bank withdrawal (off-ramp). */
  | {
      kind: 'bankWithdrawal';
      id: string;
      time: number;
      withdrawal: MockWithdrawal;
    };

export const onchainItem = (tx: TransactionMeta): MoneyActivityItem => ({
  kind: 'onchain',
  id: tx.id,
  time: tx.time ?? 0,
  tx,
});

export const accountsApiItem = (
  tx: AccountsApiActivity,
): MoneyActivityItem => ({
  kind: 'accountsApi',
  id: tx.hash,
  time: tx.time,
  tx,
});

export const cardProviderItem = (tx: CardTransaction): MoneyActivityItem => ({
  kind: 'cardProvider',
  id: tx.id,
  time: tx.timestamp,
  tx,
});

export const neobankItem = (
  tx: NeobankBankTransferActivity,
): MoneyActivityItem => ({
  kind: 'neobank',
  id: tx.id,
  time: tx.time,
  tx,
});

export const microdepositItem = (
  tx: MicrodepositActivity,
): MoneyActivityItem => ({
  kind: 'microdeposit',
  id: tx.id,
  time: tx.time,
  tx,
});

export const cashbackClaimItem = (
  claim: CardCashbackClaim,
): MoneyActivityItem => ({
  kind: 'cashbackClaim',
  id: `cashback-claim-${claim.submittedAt}`,
  time: claim.submittedAt,
  claim,
});
