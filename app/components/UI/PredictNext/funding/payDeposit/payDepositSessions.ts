import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import type {
  PredictAmount,
  PredictDepositAmountPolicy,
  PredictDepositOperation,
  PredictFundingPlan,
  PredictHex,
  PredictVenueId,
} from '../../types';

/**
 * One deposit paid through MetaMask Pay: the transfer the deposit screen
 * opened with, and what the last Continue prepared for it.
 *
 * The transaction ID is the key, because the launch source that picks the
 * screen is a navigation parameter, not transaction metadata. Only the
 * PredictNext launcher adds a session, so a transfer from anywhere else
 * never reaches the deposit routes. Sessions live in memory, like the
 * transaction itself: the wallet drops unapproved transactions on restart.
 */
export interface PayDepositSession {
  transactionId: string;
  venueId: PredictVenueId;
  /** The Funding Wallet, the transfer's sender. */
  from: PredictHex;
  /** The deposit chain and USDC of the Venue catalog's environment. */
  network: PredictDepositNetwork;
  networkClientId: string;
  amountPolicy?: PredictDepositAmountPolicy;
  /** A conflict names the operation even if its first detail read fails. */
  knownOperationId?: string;
  /** The Client Operation ID and the amount it was made for. */
  clientOperation?: { amount: PredictAmount; id: string };
  /** The deposit the last Continue created. It may still wait for its
   * address. */
  deposit?: PredictDepositOperation;
  /** Continue created `deposit` for this session. A deposit adopted from a
   * `DEPOSIT_IN_PROGRESS` conflict is not the session's: an amount edit
   * never cancels it. */
  ownsDeposit?: boolean;
  /** The deposit's checked Funding Plan, set once the transfer pays it. */
  plan?: PredictFundingPlan;
  /** Reopen amount entry after an unpayable plan is removed at review. */
  reopenAmount?: boolean;
  /** Add funds rejected the last plan. A successful Continue clears this. */
  planInvalidated?: boolean;
}

export type PayDepositSessionUpdate = Partial<
  Pick<
    PayDepositSession,
    | 'clientOperation'
    | 'deposit'
    | 'knownOperationId'
    | 'ownsDeposit'
    | 'plan'
    | 'planInvalidated'
    | 'reopenAmount'
  >
>;

const sessions = new Map<string, PayDepositSession>();
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

export const addPayDepositSession = (session: PayDepositSession): void => {
  sessions.set(session.transactionId, session);
  notify();
};

export const getPayDepositSession = (
  transactionId: string | undefined,
): PayDepositSession | undefined =>
  transactionId === undefined ? undefined : sessions.get(transactionId);

export const listPayDepositSessions = (): PayDepositSession[] => [
  ...sessions.values(),
];

/** Replaces the session with an updated copy, so subscribers see a new
 * snapshot. Answers nothing once the session is gone. */
export const updatePayDepositSession = (
  transactionId: string,
  update: PayDepositSessionUpdate,
): PayDepositSession | undefined => {
  const current = sessions.get(transactionId);
  if (!current) {
    return undefined;
  }
  const next = { ...current, ...update };
  sessions.set(transactionId, next);
  notify();
  return next;
};

export const removePayDepositSession = (transactionId: string): void => {
  if (sessions.delete(transactionId)) {
    notify();
  }
};

export const subscribePayDepositSessions = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Test seam: forgets every session. */
export const clearPayDepositSessions = (): void => {
  sessions.clear();
  notify();
};
