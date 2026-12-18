/**
 * DESIGN PROTOTYPE ONLY: copy for amounts MoonPay settles at the live rate
 * (market autoramp). Until the money arrives, what the user receives and the
 * processing fee are estimates.
 *
 * Same convention as Swaps/Bridge rows: "Est." on the label, plain value
 * (social_leaderboard.quick_buy.est_receive "Est. receive",
 * bridge.limit.est_receiving, bridge.limit.est_network_fee_per_order).
 */
export const EST_RECEIVE_LABEL = 'Est. receive';

/** Completed withdrawal: the money has arrived, so the amount is final. */
export const RECEIVED_LABEL = 'You\u2019ve received';

/** "Processing fee", or "Est. processing fee" while it can still move. */
export function processingFeeLabel(isEstimate: boolean): string {
  return isEstimate ? 'Est. processing fee' : 'Processing fee';
}

/** Estimated amount inside a sentence: "About $614.86". */
export function aboutAmount(amount: string): string {
  return 'About ' + amount;
}
