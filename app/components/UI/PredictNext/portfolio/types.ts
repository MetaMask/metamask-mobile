/**
 * The Active Venue's Predict portfolio value in USD, for a caller that adds it
 * to a wallet total. A value is present only while `ready` or `partial`.
 * `unavailable` means there is no value to show, either because Predict is
 * unavailable or because the Active Venue's implementation does not supply one
 * yet. It never means zero.
 *
 * `partial` carries the value that did load when another part of the portfolio
 * could not be read, so a balance the user holds is never discarded because a
 * positions or activity read failed. It is a subtotal, not the complete total:
 * callers that can show a completeness hint should, and callers that add it to
 * a total still add it, because the money is real.
 */
export type PredictPortfolioValue =
  | { status: 'ready'; valueUsd: number }
  | { status: 'partial'; valueUsd: number }
  | { status: 'unavailable' | 'loading' | 'error'; valueUsd?: undefined };
