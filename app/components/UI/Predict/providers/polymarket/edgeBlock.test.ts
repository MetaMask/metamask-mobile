import {
  PolymarketEdgeBlockedError,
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
  });
});
