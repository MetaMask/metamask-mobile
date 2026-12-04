import {
  PolymarketEdgeBlockedError,
  POLYMARKET_EDGE_BLOCK_TTL_MS,
  clearPolymarketEdgeBlocked,
  isPolymarketEdgeBlockResponse,
  isPolymarketEdgeBlocked,
  isPolymarketEdgeBlockedError,
  markPolymarketEdgeBlocked,
  resetPolymarketEdgeBlockedForTesting,
  subscribePolymarketEdgeBlocked,
} from './edgeBlock';

describe('edgeBlock', () => {
  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
  });

  describe('isPolymarketEdgeBlockResponse', () => {
    it('treats a 451 as an edge block', () => {
      expect(isPolymarketEdgeBlockResponse(451)).toBe(true);
    });

    it('treats a body with error code 1026 as an edge block', () => {
      expect(isPolymarketEdgeBlockResponse(403, 'error code: 1026\n')).toBe(
        true,
      );
    });

    it('does not treat other statuses or bodies as an edge block', () => {
      expect(isPolymarketEdgeBlockResponse(403, 'Forbidden')).toBe(false);
      expect(isPolymarketEdgeBlockResponse(403)).toBe(false);
      expect(isPolymarketEdgeBlockResponse(500, 'error code: 10260')).toBe(
        false,
      );
    });
  });

  describe('isPolymarketEdgeBlockedError', () => {
    it('matches the typed error and errors with its name', () => {
      const renamed = new Error('copied');
      renamed.name = 'PolymarketEdgeBlockedError';

      expect(
        isPolymarketEdgeBlockedError(new PolymarketEdgeBlockedError(451)),
      ).toBe(true);
      expect(isPolymarketEdgeBlockedError(renamed)).toBe(true);
      expect(isPolymarketEdgeBlockedError(new Error('451'))).toBe(false);
      expect(isPolymarketEdgeBlockedError('451')).toBe(false);
    });

    it('keeps the status on the error', () => {
      const error = new PolymarketEdgeBlockedError(451);

      expect(error.status).toBe(451);
      expect(error.message).toContain('status 451');
    });
  });

  describe('session flag', () => {
    it('starts unset and latches once', () => {
      const listener = jest.fn();
      subscribePolymarketEdgeBlocked(listener);

      expect(isPolymarketEdgeBlocked()).toBe(false);

      markPolymarketEdgeBlocked();
      markPolymarketEdgeBlocked();

      expect(isPolymarketEdgeBlocked()).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('stops notifying after unsubscribe', () => {
      const listener = jest.fn();
      const unsubscribe = subscribePolymarketEdgeBlocked(listener);

      unsubscribe();
      markPolymarketEdgeBlocked();

      expect(listener).not.toHaveBeenCalled();
    });

    it('lapses after the TTL so leaving the region recovers', () => {
      jest.useFakeTimers();
      const listener = jest.fn();
      subscribePolymarketEdgeBlocked(listener);

      markPolymarketEdgeBlocked();
      expect(isPolymarketEdgeBlocked()).toBe(true);

      jest.advanceTimersByTime(POLYMARKET_EDGE_BLOCK_TTL_MS);

      expect(isPolymarketEdgeBlocked()).toBe(false);
      // The lapse must notify, or a mounted hook would keep rendering true.
      expect(listener).toHaveBeenCalledTimes(2);

      jest.useRealTimers();
    });

    it('re-latches after a lapse', () => {
      jest.useFakeTimers();
      markPolymarketEdgeBlocked();
      jest.advanceTimersByTime(POLYMARKET_EDGE_BLOCK_TTL_MS);
      expect(isPolymarketEdgeBlocked()).toBe(false);

      markPolymarketEdgeBlocked();

      expect(isPolymarketEdgeBlocked()).toBe(true);
      jest.useRealTimers();
    });

    it('does not extend the TTL on a repeated latch', () => {
      jest.useFakeTimers();
      markPolymarketEdgeBlocked();

      jest.advanceTimersByTime(POLYMARKET_EDGE_BLOCK_TTL_MS - 1_000);
      markPolymarketEdgeBlocked();
      jest.advanceTimersByTime(1_000);

      expect(isPolymarketEdgeBlocked()).toBe(false);
      jest.useRealTimers();
    });

    it('clears immediately on an explicit clear and notifies', () => {
      const listener = jest.fn();
      subscribePolymarketEdgeBlocked(listener);
      markPolymarketEdgeBlocked();

      clearPolymarketEdgeBlocked();

      expect(isPolymarketEdgeBlocked()).toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
    });
  });
});
