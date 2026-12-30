import type { TransactionType } from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';

export interface UpdateTransactionPayAmountCall {
  nestedTransactionIndex: number;
  transactionData: Hex;
  type?: TransactionType;
  to?: Hex;
  value?: Hex;
}
