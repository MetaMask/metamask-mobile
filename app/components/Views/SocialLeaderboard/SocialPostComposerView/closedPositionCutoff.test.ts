import {
  CLOSED_POSITION_COMMENT_CUTOFF_MS,
  isClosedPositionPastCommentCutoff,
  isPositionClosedCutoffError,
  POSITION_CLOSED_CUTOFF_ERROR_CODE,
} from './closedPositionCutoff';

describe('isClosedPositionPastCommentCutoff', () => {
  const closedAtMs = Date.parse('2026-12-17T10:00:00.000Z');

  it('returns false when closed at exactly T + 3h (ms timestamp)', () => {
    expect(
      isClosedPositionPastCommentCutoff(
        { lastTradeAt: closedAtMs },
        closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS,
      ),
    ).toBe(false);
  });

  it('returns true at T + 3h + 1s (ms timestamp)', () => {
    expect(
      isClosedPositionPastCommentCutoff(
        { lastTradeAt: closedAtMs },
        closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS + 1000,
      ),
    ).toBe(true);
  });

  it('normalizes seconds-based timestamps', () => {
    const closedAtSeconds = Math.floor(closedAtMs / 1000);
    expect(
      isClosedPositionPastCommentCutoff(
        { lastTradeAt: closedAtSeconds },
        closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS,
      ),
    ).toBe(false);
    expect(
      isClosedPositionPastCommentCutoff(
        { lastTradeAt: closedAtSeconds },
        closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS + 1000,
      ),
    ).toBe(true);
  });

  it('fails open for non-positive or non-finite timestamps', () => {
    expect(
      isClosedPositionPastCommentCutoff({ lastTradeAt: 0 }, closedAtMs),
    ).toBe(false);
    expect(
      isClosedPositionPastCommentCutoff({ lastTradeAt: -1 }, closedAtMs),
    ).toBe(false);
    expect(
      isClosedPositionPastCommentCutoff(
        { lastTradeAt: Number.NaN },
        closedAtMs,
      ),
    ).toBe(false);
  });
});

describe('isPositionClosedCutoffError', () => {
  it('matches structured errorCode or code', () => {
    expect(
      isPositionClosedCutoffError({
        httpStatus: 400,
        errorCode: POSITION_CLOSED_CUTOFF_ERROR_CODE,
      }),
    ).toBe(true);
    expect(
      isPositionClosedCutoffError({
        code: POSITION_CLOSED_CUTOFF_ERROR_CODE,
      }),
    ).toBe(true);
  });

  it('matches server error message or embedded error code', () => {
    expect(
      isPositionClosedCutoffError(
        new Error(
          'Cannot post commentary more than 3 hours after a position closes',
        ),
      ),
    ).toBe(true);
    expect(
      isPositionClosedCutoffError(
        new Error(`Request failed: ${POSITION_CLOSED_CUTOFF_ERROR_CODE}`),
      ),
    ).toBe(true);
  });

  it('returns false for unrelated errors', () => {
    expect(isPositionClosedCutoffError(new Error('network down'))).toBe(false);
    expect(isPositionClosedCutoffError({ httpStatus: 400 })).toBe(false);
    expect(isPositionClosedCutoffError(null)).toBe(false);
  });
});
