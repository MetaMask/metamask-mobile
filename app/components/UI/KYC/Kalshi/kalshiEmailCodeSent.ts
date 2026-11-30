/**
 * When the last Kalshi email code was sent from this app run, in milliseconds.
 *
 * kyc-api reports one step for both the email and its code, and the screen
 * forgets everything when it closes, so this is kept in module memory: it
 * outlives the screen but not the app. It serves two purposes. The code screen
 * sends the first code on its own only when nothing was sent yet, so leaving
 * and coming back does not send another. The "Resend code" countdown is worked
 * out from it, so it keeps running when the screen is opened again.
 *
 * When the app is killed it is gone, so the first code is sent again on the
 * next visit.
 */
let sentAt: number | undefined;

/**
 * @returns When the last code was sent, or `undefined` if none was sent from
 * this app run.
 */
export const getKalshiEmailCodeSentAt = (): number | undefined => sentAt;

/**
 * Records that a code was just sent.
 *
 * @param now - The current time in milliseconds.
 */
export const markKalshiEmailCodeSent = (now: number = Date.now()): void => {
  sentAt = now;
};

/**
 * Forgets it, once the email step is over or the flow started again, so the
 * next time the code screen opens it sends the first code.
 */
export const clearKalshiEmailCodeSent = (): void => {
  sentAt = undefined;
};
