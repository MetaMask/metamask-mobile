/**
 * DESIGN PROTOTYPE ONLY (explore/vba-withdraw-offramp).
 *
 * In-memory mocks for the VBA Withdraw (off-ramp) v1 flow. Nothing here talks
 * to MoonPay or any network: every input is accepted, quotes and fees are
 * fabricated, and state resets when the app restarts.
 */
import { useSyncExternalStore } from 'react';

export type WithdrawMarket = 'US' | 'BR';
export type WithdrawCurrency = 'USD' | 'BRL';
export type WithdrawRail = 'ACH' | 'Pix';
export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export interface MockBankAccount {
  id: string;
  nickname: string;
  bankName: string;
  market: WithdrawMarket;
  currency: WithdrawCurrency;
  rail: WithdrawRail;
  /** Last 4 digits (US) or a masked Pix key (BR). */
  mask: string;
  holderName: string;
  /** False when the account belongs to someone else. Defaults to own. */
  isOwn?: boolean;
  /** Recipient's address, asked only for someone else's account. */
  holderAddress?: string;
  pixKeyType?: PixKeyType;
}

export type MockWithdrawalStatus = 'withdrawing' | 'withdrawn' | 'failed';

export interface MockQuote {
  rate: number;
  musdAmount: number;
  grossLocal: number;
  transactionFee: number;
  bankingFee: number;
  networkFee: number;
  totalFees: number;
  received: number;
}

export interface MockWithdrawal {
  id: string;
  status: MockWithdrawalStatus;
  time: number;
  account: MockBankAccount;
  quote: MockQuote;
  /**
   * Two steps: 1 = MetaMask sends mUSD to MoonPay (on-chain),
   * 2 = MoonPay sends the payout to the bank. While withdrawing, this is the
   * step in progress (defaults to 2).
   */
  step?: 1 | 2;
  /** Which step failed, for a failed withdrawal (defaults to 2). */
  failedStep?: 1 | 2;
  failureReason?: string;
}

/**
 * US-first: Brazil (BRL / Pix) is hidden for now. Flip to true to bring back
 * the Nubank account, the US/Brazil toggle and the BRL activity item.
 */
export const SHOW_BRAZIL = false;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MOCK_HOLDER_NAME = 'Alex Morgan';
export const MOCK_HOLDER_ADDRESS = '535 Mission St, San Francisco, CA 94105';
export const MOCK_AVAILABLE_MUSD = 2480.52;
export const MOCK_BASE_RATE: Record<WithdrawCurrency, number> = {
  USD: 1,
  BRL: 5.4218,
};
export const MOCK_REMAINING_LIMIT: Record<WithdrawCurrency, number> = {
  USD: 8500,
  BRL: 46250,
};
export const MOCK_MINIMUM: Record<WithdrawCurrency, number> = {
  USD: 1,
  BRL: 1,
};
/** Quotes lock for 10 minutes (USD and BRL). */
export const QUOTE_LOCK_SECONDS: Record<WithdrawCurrency, number> = {
  USD: 10 * 60,
  BRL: 10 * 60,
};

const FEE_BPS = 0.0075; // MoonPay transaction fee incl. partner fee (mock)
const BANKING_FEE: Record<WithdrawCurrency, number> = { USD: 0.5, BRL: 0 };
const NETWORK_FEE: Record<WithdrawCurrency, number> = { USD: 0.12, BRL: 0.64 };

export const CURRENCY_SYMBOL: Record<WithdrawCurrency, string> = {
  USD: '$',
  BRL: 'R$',
};

// ---------------------------------------------------------------------------
// Formatting + quote math
// ---------------------------------------------------------------------------

function group(n: number, decimals = 2): string {
  const [int, dec] = Math.abs(n).toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec ? `${grouped}.${dec}` : grouped;
}

export function formatLocal(currency: WithdrawCurrency, n: number): string {
  return `${n < 0 ? '-' : ''}${CURRENCY_SYMBOL[currency]}${group(n)}`;
}

export function formatMusd(n: number): string {
  return `${group(n)} mUSD`;
}

export function formatRate(currency: WithdrawCurrency, rate: number): string {
  return currency === 'USD'
    ? `1 mUSD = $${rate.toFixed(2)}`
    : `1 mUSD = R$${rate.toFixed(4)}`;
}

export function buildQuote(
  currency: WithdrawCurrency,
  musdAmount: number,
  rate = MOCK_BASE_RATE[currency],
): MockQuote {
  const grossLocal = musdAmount * rate;
  const transactionFee = musdAmount > 0 ? grossLocal * FEE_BPS : 0;
  const bankingFee = musdAmount > 0 ? BANKING_FEE[currency] : 0;
  const networkFee = musdAmount > 0 ? NETWORK_FEE[currency] : 0;
  const totalFees = transactionFee + bankingFee + networkFee;
  return {
    rate,
    musdAmount,
    grossLocal,
    transactionFee,
    bankingFee,
    networkFee,
    totalFees,
    received: Math.max(grossLocal - totalFees, 0),
  };
}

/** Review's Estimated arrival: same date as Submitted and activity details. */
export function arrivalEstimate(rail: WithdrawRail): string {
  return rail === 'Pix' ? 'In seconds' : arrivalDate(Date.now());
}

export function accountSubtitle(account: MockBankAccount): string {
  return `${account.bankName} ${account.mask}`;
}

/** Screen reader label for a masked account number, e.g. "ending in 4821". */
export function maskA11yLabel(account: MockBankAccount): string {
  const digits = account.mask.replace(/\D/g, '');
  return digits ? `ending in ${digits}` : account.mask;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Mock ACH arrival: next business day after the withdrawal started. */
export function arrivalDate(time: number): string {
  const d = new Date(time);
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  // Manual "Dec 9": Hermes ignores toLocaleDateString options.
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function accountShortLabel(account: MockBankAccount): string {
  return `${account.nickname} ${account.rail === 'ACH' ? '••••\u00A0' : ''}${
    account.rail === 'ACH' ? account.mask.replace(/\D/g, '') : ''
  }`.trim();
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

const CHASE: MockBankAccount = {
  id: 'acct-chase',
  nickname: 'Chase checking',
  bankName: 'Chase',
  market: 'US',
  currency: 'USD',
  rail: 'ACH',
  mask: '••••\u00A04821',
  holderName: MOCK_HOLDER_NAME,
};

const WELLS_OTHER: MockBankAccount = {
  id: 'acct-wells-alex',
  nickname: 'Alex Chen',
  bankName: 'Wells Fargo',
  market: 'US',
  currency: 'USD',
  rail: 'ACH',
  mask: '••••\u00A03307',
  holderName: 'Alex Chen',
  isOwn: false,
  holderAddress: '1 Market St, San Francisco, CA 94105',
};

const NUBANK: MockBankAccount = {
  id: 'acct-nubank',
  nickname: 'Nubank',
  bankName: 'Nu Pagamentos',
  market: 'BR',
  currency: 'BRL',
  rail: 'Pix',
  mask: 'CPF ••• 901',
  holderName: MOCK_HOLDER_NAME,
  pixKeyType: 'cpf',
};

const HOUR = 60 * 60 * 1000;
const now = Date.now();

const SEED_WITHDRAWALS: MockWithdrawal[] = [
  {
    id: 'wd-withdrawing-0',
    status: 'withdrawing',
    step: 1,
    time: now - 2 * 60 * 1000,
    account: CHASE,
    quote: buildQuote('USD', 100),
  },
  {
    id: 'wd-withdrawing-1',
    status: 'withdrawing',
    step: 2,
    time: now - 2 * HOUR,
    account: CHASE,
    quote: buildQuote('USD', 250),
  },
  SHOW_BRAZIL
    ? {
        id: 'wd-withdrawn-1',
        status: 'withdrawn',
        time: now - 26 * HOUR,
        account: NUBANK,
        quote: buildQuote('BRL', 200),
      }
    : {
        id: 'wd-withdrawn-1',
        status: 'withdrawn',
        time: now - 26 * HOUR,
        account: CHASE,
        quote: buildQuote('USD', 400),
      },
  {
    id: 'wd-failed-1',
    status: 'failed',
    time: now - 74 * HOUR,
    account: CHASE,
    quote: buildQuote('USD', 500),
    failedStep: 2,
    failureReason: 'Check your account details and try again.',
  },
  {
    id: 'wd-failed-2',
    status: 'failed',
    time: now - 6 * 24 * HOUR,
    account: CHASE,
    quote: buildQuote('USD', 80),
    failedStep: 1,
    failureReason: 'The transfer to MoonPay didn’t go through. Try again.',
  },
  {
    id: 'wd-withdrawn-2',
    status: 'withdrawn',
    time: now - 9 * 24 * HOUR,
    account: CHASE,
    quote: buildQuote('USD', 1200),
  },
];

// ---------------------------------------------------------------------------
// Tiny external store
// ---------------------------------------------------------------------------

interface BankWithdrawState {
  savedAccounts: MockBankAccount[];
  withdrawals: MockWithdrawal[];
  selectedAccount?: MockBankAccount;
  musdAmount: number;
}

let state: BankWithdrawState = {
  savedAccounts: SHOW_BRAZIL
    ? [CHASE, NUBANK, WELLS_OTHER]
    : [CHASE, WELLS_OTHER],
  withdrawals: SEED_WITHDRAWALS,
  // Default To account: the first own saved account (Chase ••••4821).
  selectedAccount: CHASE,
  musdAmount: 0,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<BankWithdrawState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => state;

export function useBankWithdrawState(): BankWithdrawState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export const bankWithdrawActions = {
  selectAccount(account: MockBankAccount) {
    setState({ selectedAccount: account, musdAmount: 0 });
  },
  /** New accounts are saved right away so the To row and the list match. */
  addAccount(account: MockBankAccount) {
    const isSaved = state.savedAccounts.some((a) => a.id === account.id);
    setState({
      selectedAccount: account,
      musdAmount: 0,
      savedAccounts: isSaved
        ? state.savedAccounts
        : [...state.savedAccounts, account],
    });
  },
  setAmount(musdAmount: number) {
    setState({ musdAmount });
  },
  submit(quote: MockQuote): MockWithdrawal | undefined {
    if (!state.selectedAccount) {
      return undefined;
    }
    const withdrawal: MockWithdrawal = {
      id: `wd-${Date.now()}`,
      status: 'withdrawing',
      step: 1,
      time: Date.now(),
      account: state.selectedAccount,
      quote,
    };
    const isSaved = state.savedAccounts.some(
      (a) => a.id === withdrawal.account.id,
    );
    setState({
      withdrawals: [withdrawal, ...state.withdrawals],
      savedAccounts: isSaved
        ? state.savedAccounts
        : [...state.savedAccounts, withdrawal.account],
    });
    // Mock: the on-chain send to MoonPay confirms after a few seconds.
    setTimeout(() => {
      setState({
        withdrawals: state.withdrawals.map((w) =>
          w.id === withdrawal.id && w.status === 'withdrawing'
            ? { ...w, step: 2 }
            : w,
        ),
      });
    }, 6000);
    // Pix settles in real time; flip the mock to Withdrawn after a few seconds.
    if (withdrawal.account.rail === 'Pix') {
      setTimeout(() => {
        setState({
          withdrawals: state.withdrawals.map((w) =>
            w.id === withdrawal.id ? { ...w, status: 'withdrawn' } : w,
          ),
        });
      }, 8000);
    }
    return withdrawal;
  },
};

/** Saved accounts for one path (own vs someone else's), read outside React. */
export function getSavedAccounts(isOwn: boolean): MockBankAccount[] {
  return state.savedAccounts.filter((a) => (a.isOwn ?? true) === isOwn);
}

export function getMockWithdrawals(): MockWithdrawal[] {
  return state.withdrawals;
}

export function useMockWithdrawals(): MockWithdrawal[] {
  return useBankWithdrawState().withdrawals;
}

/** Non-blocking warning for withdrawals to someone else's account. */
export const THIRD_PARTY_WARNING =
  'Only send to people you trust. Bank transfers can\u2019t be reversed.';
