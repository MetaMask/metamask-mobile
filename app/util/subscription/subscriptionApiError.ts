/** Subscription API error codes the refund flow reacts to. */
export const SUBSCRIPTION_API_ERROR_CODES = {
  /** Subscribe: the profile used all its refunds. */
  SUBSCRIPTION_REFUND_LIMIT_REACHED: 'E114',
  REFUND_NOT_ALLOWED: 'E700',
  REFUND_ALREADY_REQUESTED: 'E701',
  REFUND_NO_PAID_INVOICE: 'E702',
  REFUND_WINDOW_EXPIRED: 'E703',
  REFUND_LIMIT_REACHED: 'E704',
  REFUND_REQUIRES_IMMEDIATE_CANCEL: 'E705',
  /** 409: the refund amount differs from the one the user saw. */
  REFUND_AMOUNT_CHANGED: 'E706',
} as const;

export type SubscriptionApiErrorCode =
  (typeof SUBSCRIPTION_API_ERROR_CODES)[keyof typeof SUBSCRIPTION_API_ERROR_CODES];

const ERROR_CODE_PATTERN = /errorCode: (E\d{3})/u;
const MAX_CAUSE_DEPTH = 5;

/**
 * Reads the Subscription API `errorCode` from an error.
 *
 * The core controller puts the code into the error message and keeps the
 * original error as `cause`, so this walks the cause chain.
 *
 * TODO(core): replace with the typed error from the core follow-up PR.
 *
 * @param error - Error thrown by a SubscriptionController call.
 * @returns The code (for example `E706`), or undefined when there is none.
 */
export const getSubscriptionApiErrorCode = (
  error: unknown,
): string | undefined => {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
    if (!(current instanceof Error)) {
      return undefined;
    }
    const match = ERROR_CODE_PATTERN.exec(current.message);
    if (match) {
      return match[1];
    }
    current = current.cause;
  }
  return undefined;
};
