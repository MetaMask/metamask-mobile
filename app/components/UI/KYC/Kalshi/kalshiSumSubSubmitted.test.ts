import {
  clearKalshiSumSubSubmitted,
  getRecentKalshiSumSubSubmission,
  KALSHI_SUMSUB_SUBMISSION_MEMORY_MS,
  markKalshiSumSubSubmitted,
} from './kalshiSumSubSubmitted';

describe('kalshiSumSubSubmitted', () => {
  beforeEach(() => {
    clearKalshiSumSubSubmitted();
  });

  it('starts without a submission', () => {
    expect(getRecentKalshiSumSubSubmission()).toBeUndefined();
  });

  it('remembers a submission and where it came from', () => {
    markKalshiSumSubSubmitted(true, 1_000);

    expect(getRecentKalshiSumSubSubmission(1_000)).toEqual({
      at: 1_000,
      fromRetry: true,
    });
  });

  it('uses the current time when none is given', () => {
    const before = Date.now();

    markKalshiSumSubSubmitted(false);

    const submission = getRecentKalshiSumSubSubmission();
    expect(submission?.at).toBeGreaterThanOrEqual(before);
    expect(submission?.at).toBeLessThanOrEqual(Date.now());
  });

  it('stops counting a submission once it is too old', () => {
    markKalshiSumSubSubmitted(false, 1_000);

    expect(
      getRecentKalshiSumSubSubmission(
        1_000 + KALSHI_SUMSUB_SUBMISSION_MEMORY_MS - 1,
      ),
    ).toBeDefined();
    expect(
      getRecentKalshiSumSubSubmission(
        1_000 + KALSHI_SUMSUB_SUBMISSION_MEMORY_MS,
      ),
    ).toBeUndefined();
  });

  it('forgets once cleared', () => {
    markKalshiSumSubSubmitted(false, 1_000);

    clearKalshiSumSubSubmitted();

    expect(getRecentKalshiSumSubSubmission(1_000)).toBeUndefined();
  });
});
