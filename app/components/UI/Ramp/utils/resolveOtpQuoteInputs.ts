import type { HeadlessSession } from '../headless/types';

export interface OtpQuoteInputs {
  amount: string;
  currency: string;
  assetId: string;
}

export interface ResolveOtpQuoteInputsArgs {
  /** `amount` route param forwarded to OtpCode. */
  amount?: string;
  /** `currency` route param forwarded to OtpCode. */
  currency?: string;
  /** `assetId` route param forwarded to OtpCode. */
  assetId?: string;
  /** Id of the headless session that owns this OTP flow, when headless. */
  headlessSessionId?: string;
  /** Live headless session for this OTP flow, when there is one. */
  headlessSession?: HeadlessSession;
  /**
   * Currency of the user's active region. Only used when a headless session
   * did not specify a currency, which is the same default `HeadlessHost` used
   * when it asked for the quote.
   */
  regionCurrency?: string;
}

function isTerminalStatus(status: HeadlessSession['status']): boolean {
  return (
    status === 'completed' || status === 'cancelled' || status === 'failed'
  );
}

/**
 * Resolves the amount, currency, and asset id used to re-fetch the Transak
 * quote once OTP verification succeeds.
 *
 * The three values always come from a single source so that a quote is never
 * built from a mix of route params, session params, and region data. The route
 * params win when all three are present, because they are derived from the
 * quote the user was looking at when authentication was triggered. Otherwise
 * the live headless session params are used, which are the values the consumer
 * requested the quote with. A session that already ended is not used because
 * its params describe a flow that is over. In a headless flow (a
 * `headlessSessionId` is set) a missing or ended session returns `null` even
 * when the route params are complete, so a flow the consumer already closed
 * never quotes.
 *
 * Returns `null` when neither source is complete, so the caller can fail
 * explicitly instead of quoting with guessed inputs.
 *
 * @param args - Route params, headless session, and region currency.
 * @returns The resolved quote inputs, or `null` when they cannot be resolved.
 */
export function resolveOtpQuoteInputs({
  amount,
  currency,
  assetId,
  headlessSessionId,
  headlessSession,
  regionCurrency,
}: ResolveOtpQuoteInputsArgs): OtpQuoteInputs | null {
  if (
    headlessSessionId &&
    (!headlessSession || isTerminalStatus(headlessSession.status))
  ) {
    return null;
  }

  if (amount && currency && assetId) {
    return { amount, currency, assetId };
  }

  if (!headlessSession || isTerminalStatus(headlessSession.status)) {
    return null;
  }

  const sessionAmount = headlessSession.params.amount;
  const sessionAssetId = headlessSession.params.assetId;
  const sessionCurrency = headlessSession.params.currency ?? regionCurrency;
  const numericAmount = Number(sessionAmount);

  if (
    sessionAmount == null ||
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0 ||
    !sessionAssetId ||
    !sessionCurrency
  ) {
    return null;
  }

  return {
    amount: String(sessionAmount),
    currency: sessionCurrency,
    assetId: sessionAssetId,
  };
}
