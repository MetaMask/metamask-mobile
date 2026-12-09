import { IconName } from '@metamask/design-system-react-native';
import type { MoneyTransactionDisplayInfo } from '../../hooks/useMoneyTransactionDisplayInfo';
import { formatLocal, type MockWithdrawal } from './mockBankWithdraw';

// Same verb pattern as the Money activity list (Deposited / Depositing /
// Deposit failed). "Withdrawn" = MoonPay sent it to the bank.
export const WITHDRAWAL_LABEL: Record<MockWithdrawal['status'], string> = {
  withdrawing: 'Withdrawing',
  withdrawn: 'Withdrawn',
  failed: 'Withdrawal failed',
};

/**
 * DESIGN PROTOTYPE: row display for a mocked bank withdrawal, using the
 * standard Money activity row (ActivityRowView): neutral action icon, verb
 * title (red when failed, spinner when pending), short subtitle naming the
 * account, and the dollar amount on the right.
 */
export function bankWithdrawalDisplayInfo(
  w: MockWithdrawal,
): MoneyTransactionDisplayInfo {
  const failed = w.status === 'failed';
  const amount = formatLocal(w.account.currency, w.quote.grossLocal);
  return {
    label: WITHDRAWAL_LABEL[w.status],
    description: `${w.account.bankName} ${w.account.mask}`,
    primaryAmount: '',
    // Nothing left the account on a failed withdrawal, so no minus sign.
    fiatAmount: failed ? amount : `-${amount}`,
    isIncoming: false,
    icon: IconName.Arrow2UpRight,
    status: failed
      ? 'failed'
      : w.status === 'withdrawing'
        ? 'pending'
        : 'confirmed',
  };
}
