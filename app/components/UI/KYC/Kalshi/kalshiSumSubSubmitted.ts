/**
 * How long a SumSub submission is remembered. kyc-api can keep reporting the
 * SumSub step until the relay hears about a submission, and reopening the flow
 * in that time should show the pending page rather than open SumSub again.
 */
export const KALSHI_SUMSUB_SUBMISSION_MEMORY_MS = 10 * 60_000;

export interface KalshiSumSubSubmission {
  /** When SumSub reported the submission, in milliseconds. */
  at: number;
  /** Whether it was a resubmission from the retry page. */
  fromRetry: boolean;
}

/**
 * The last Kalshi SumSub submission this app run. Kept in module memory, so it
 * outlives the screen but not the app.
 */
let submission: KalshiSumSubSubmission | undefined;

/**
 * @param now - The current time in milliseconds.
 * @returns The last submission, if it is recent enough to still count.
 */
export const getRecentKalshiSumSubSubmission = (
  now: number = Date.now(),
): KalshiSumSubSubmission | undefined =>
  submission && now - submission.at < KALSHI_SUMSUB_SUBMISSION_MEMORY_MS
    ? submission
    : undefined;

/**
 * Records that SumSub just reported a submission.
 *
 * @param fromRetry - Whether it was a resubmission from the retry page.
 * @param now - The current time in milliseconds.
 */
export const markKalshiSumSubSubmitted = (
  fromRetry: boolean,
  now: number = Date.now(),
): void => {
  submission = { at: now, fromRetry };
};

/** Forgets the submission, so the next SumSub page opens SumSub again. */
export const clearKalshiSumSubSubmitted = (): void => {
  submission = undefined;
};
