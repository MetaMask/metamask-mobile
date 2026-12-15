/**
 * When the last Kalshi email code was sent this app run, in milliseconds.
 * Kept in module memory, so it outlives the screen but not the app. It stops
 * the first code from being sent again on reopen and drives "Resend code".
 */
let sentAt: number | undefined;

/** @returns When the last code was sent, or `undefined` if none was. */
export const getKalshiEmailCodeSentAt = (): number | undefined => sentAt;

/**
 * Records that a code was just sent.
 *
 * @param now - The current time in milliseconds.
 */
export const markKalshiEmailCodeSent = (now: number = Date.now()): void => {
  sentAt = now;
};

/** Forgets the record, so the next code page sends the first code. */
export const clearKalshiEmailCodeSent = (): void => {
  sentAt = undefined;
};
