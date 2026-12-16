import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import type { PredictAmount, PredictVenueId } from '../../types';
import {
  addPayDepositSession,
  clearPayDepositSessions,
  getPayDepositSession,
  listPayDepositSessions,
  removePayDepositSession,
  subscribePayDepositSessions,
  updatePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';

const makeSession = (
  overrides: Partial<PayDepositSession> = {},
): PayDepositSession => ({
  transactionId: 'tx-1',
  venueId: 'kalshi' as PredictVenueId,
  from: '0x1111111111111111111111111111111111111111',
  network: BASE_DEPOSIT_NETWORK,
  networkClientId: 'base-mainnet',
  ...overrides,
});

const CLIENT_OPERATION = {
  amount: '5000000' as PredictAmount,
  id: 'client-op-1',
};

const unsubscribers: (() => void)[] = [];

const subscribe = (listener: () => void): (() => void) => {
  const unsubscribe = subscribePayDepositSessions(listener);
  unsubscribers.push(unsubscribe);
  return unsubscribe;
};

describe('payDepositSessions', () => {
  beforeEach(() => {
    clearPayDepositSessions();
  });

  afterEach(() => {
    unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  });

  describe('addPayDepositSession', () => {
    it('stores the session under its transaction ID', () => {
      const session = makeSession();

      addPayDepositSession(session);

      expect(getPayDepositSession('tx-1')).toBe(session);
    });

    it('lists every open session', () => {
      const first = makeSession();
      const second = makeSession({ transactionId: 'tx-2' });
      addPayDepositSession(first);
      addPayDepositSession(second);

      expect(listPayDepositSessions()).toStrictEqual([first, second]);
    });

    it('replaces an existing session with the same transaction ID', () => {
      addPayDepositSession(makeSession({ networkClientId: 'old-client' }));
      const replacement = makeSession({ networkClientId: 'new-client' });

      addPayDepositSession(replacement);

      expect(getPayDepositSession('tx-1')).toBe(replacement);
    });
  });

  describe('getPayDepositSession', () => {
    it('returns undefined for an undefined transaction ID', () => {
      addPayDepositSession(makeSession());

      const result = getPayDepositSession(undefined);

      expect(result).toBeUndefined();
    });

    it('returns undefined for a transaction ID with no session', () => {
      addPayDepositSession(makeSession());

      const result = getPayDepositSession('tx-unknown');

      expect(result).toBeUndefined();
    });
  });

  describe('updatePayDepositSession', () => {
    it('returns a new session object with the update merged in', () => {
      const session = makeSession();
      addPayDepositSession(session);

      const result = updatePayDepositSession('tx-1', {
        clientOperation: CLIENT_OPERATION,
      });

      expect(result).toStrictEqual({
        ...session,
        clientOperation: CLIENT_OPERATION,
      });
      expect(result).not.toBe(session);
    });

    it('stores the updated session', () => {
      addPayDepositSession(makeSession());

      const result = updatePayDepositSession('tx-1', {
        clientOperation: CLIENT_OPERATION,
      });

      expect(getPayDepositSession('tx-1')).toBe(result);
    });

    it('returns undefined and adds no session for an unknown transaction ID', () => {
      const listener = jest.fn();
      subscribe(listener);

      const result = updatePayDepositSession('tx-unknown', {
        clientOperation: CLIENT_OPERATION,
      });

      expect(result).toBeUndefined();
      expect(getPayDepositSession('tx-unknown')).toBeUndefined();
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('removePayDepositSession', () => {
    it('deletes the session', () => {
      addPayDepositSession(makeSession());

      removePayDepositSession('tx-1');

      expect(getPayDepositSession('tx-1')).toBeUndefined();
    });

    it('keeps sessions for other transaction IDs', () => {
      const other = makeSession({ transactionId: 'tx-2' });
      addPayDepositSession(makeSession());
      addPayDepositSession(other);

      removePayDepositSession('tx-1');

      expect(getPayDepositSession('tx-2')).toBe(other);
    });

    it('does not notify listeners for a transaction ID with no session', () => {
      const listener = jest.fn();
      subscribe(listener);

      removePayDepositSession('tx-unknown');

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('subscribePayDepositSessions', () => {
    it('calls the listener when a session is added, updated or removed', () => {
      const listener = jest.fn();
      subscribe(listener);

      addPayDepositSession(makeSession());
      updatePayDepositSession('tx-1', { clientOperation: CLIENT_OPERATION });
      removePayDepositSession('tx-1');

      expect(listener).toHaveBeenCalledTimes(3);
    });

    it('stops calling the listener after unsubscribe', () => {
      const listener = jest.fn();
      const unsubscribe = subscribe(listener);

      unsubscribe();
      addPayDepositSession(makeSession());

      expect(listener).not.toHaveBeenCalled();
    });

    it('keeps calling other listeners after one unsubscribes', () => {
      const removed = jest.fn();
      const kept = jest.fn();
      const unsubscribe = subscribe(removed);
      subscribe(kept);

      unsubscribe();
      addPayDepositSession(makeSession());

      expect(removed).not.toHaveBeenCalled();
      expect(kept).toHaveBeenCalledTimes(1);
    });
  });

  describe('clearPayDepositSessions', () => {
    it('deletes every session and notifies listeners', () => {
      addPayDepositSession(makeSession());
      addPayDepositSession(makeSession({ transactionId: 'tx-2' }));
      const listener = jest.fn();
      subscribe(listener);

      clearPayDepositSessions();

      expect(getPayDepositSession('tx-1')).toBeUndefined();
      expect(getPayDepositSession('tx-2')).toBeUndefined();
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });
});
