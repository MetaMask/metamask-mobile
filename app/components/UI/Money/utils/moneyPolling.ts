import type { QueryState } from '@tanstack/react-query';
import {
  MONEY_BALANCE_POLL_INTERVAL_MS,
  MONEY_VAULT_POLL_INTERVAL_MS,
} from '../constants/polling';

type PollState = Pick<
  QueryState,
  'dataUpdatedAt' | 'errorUpdatedAt' | 'fetchStatus'
>;

export type MoneyRefetchInterval =
  | number
  | false
  | ((query: { state: PollState }) => number | false);

/**
 * Derives the next poll from this observer's query state, so pausing doesn't
 * reset the deadline. A settled error starts a new interval instead of a retry loop.
 *
 * @param interval - Regular polling cadence, or false to disable it.
 * @returns An observer interval that preserves the existing deadline.
 */
export function moneyPollingDeadline(
  interval: number | false,
): MoneyRefetchInterval {
  if (interval === false) {
    return false;
  }
  return ({ state }) => {
    if (state.fetchStatus !== 'idle') {
      return false;
    }
    const lastSettledAt = Math.max(state.dataUpdatedAt, state.errorUpdatedAt);
    const age = lastSettledAt ? Math.max(0, Date.now() - lastSettledAt) : 0;
    // TanStack treats zero as disabled. An overdue query runs on the next tick.
    return Math.max(1, interval - age);
  };
}

export const MONEY_BALANCE_POLL_DEADLINE = moneyPollingDeadline(
  MONEY_BALANCE_POLL_INTERVAL_MS,
);
export const MONEY_VAULT_POLL_DEADLINE = moneyPollingDeadline(
  MONEY_VAULT_POLL_INTERVAL_MS,
);
