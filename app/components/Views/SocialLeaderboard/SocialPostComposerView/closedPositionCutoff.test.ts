import { POSITION_CLOSED_CUTOFF_ERROR_CODE } from '#app/core/Social';
import {
  CLOSED_POSITION_COMMENT_CUTOFF_MS,
  isClosedPositionPastCommentCutoff,
  isPositionClosedCutoffError,
} from './closedPositionCutoff';

describe('isClosedPositionPastCommentCutoff', () => {
  const closedAtMs = Date.parse('2026-12-17T10:00:00.000Z');
  const closedAtSeconds = Math.floor(closedAtMs / 1000);

  it('returns false when closed at exactly T + 3h (ms timestamp)', () => {
    const result = isClosedPositionPastCommentCutoff(
      { lastTradeAt: closedAtMs },
      closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS,
    );

    expect(result).toBe(false);
  });

  it('returns true at T + 3h + 1s (ms timestamp)', () => {
    const result = isClosedPositionPastCommentCutoff(
      { lastTradeAt: closedAtMs },
      closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS + 1000,
    );

    expect(result).toBe(true);
  });

  it('returns false at T + 3h for seconds-based timestamps', () => {
    const result = isClosedPositionPastCommentCutoff(
      { lastTradeAt: closedAtSeconds },
      closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS,
    );

    expect(result).toBe(false);
  });

  it('returns true at T + 3h + 1s for seconds-based timestamps', () => {
    const result = isClosedPositionPastCommentCutoff(
      { lastTradeAt: closedAtSeconds },
      closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS + 1000,
    );

    expect(result).toBe(true);
  });

  it.each([0, -1, Number.NaN])(
    'fails open and returns false for invalid lastTradeAt %p',
    (lastTradeAt) => {
      const result = isClosedPositionPastCommentCutoff(
        { lastTradeAt },
        closedAtMs,
      );

      expect(result).toBe(false);
    },
  );
});

describe('isPositionClosedCutoffError', () => {
  it.each([
    [
      'structured errorCode',
      { httpStatus: 400, errorCode: POSITION_CLOSED_CUTOFF_ERROR_CODE },
    ],
    ['structured code', { code: POSITION_CLOSED_CUTOFF_ERROR_CODE }],
    [
      'server error message',
      new Error(
        'Cannot post commentary more than 3 hours after a position closes',
      ),
    ],
    [
      'embedded error code in message',
      new Error(`Request failed: ${POSITION_CLOSED_CUTOFF_ERROR_CODE}`),
    ],
  ])('returns true for %s', (_label, error) => {
    const result = isPositionClosedCutoffError(error);

    expect(result).toBe(true);
  });

  it.each([
    ['generic Error', new Error('network down')],
    ['400 without errorCode', { httpStatus: 400 }],
    ['null', null],
  ])('returns false for %s', (_label, error) => {
    const result = isPositionClosedCutoffError(error);

    expect(result).toBe(false);
  });
});
