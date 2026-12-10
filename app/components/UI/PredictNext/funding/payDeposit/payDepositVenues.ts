import { TransactionType } from '@metamask/transaction-controller';
import type { PredictVenueId } from '../../types';

/** How MetaMask Pay types and quotes a Venue's deposit transfer. */
export interface PayDepositVenue {
  transactionType: TransactionType;
  /** Whether the deposit address must receive exactly the amount, with no
   * surplus. Set here until the backend serves Venue config (PRED-1662). */
  isTrueExactOutput: boolean;
}

/** Venues that take deposits through MetaMask Pay. */
const PAY_DEPOSIT_VENUES: Readonly<Record<string, PayDepositVenue>> = {
  // Kalshi matches a deposit by its exact amount.
  kalshi: {
    transactionType: TransactionType.predictKalshiDeposit,
    isTrueExactOutput: true,
  },
};

/** Whether the type is the deposit transfer type of a Venue that takes
 * MetaMask Pay deposits. */
export const isPayDepositTransactionType = (
  type: TransactionType | undefined,
): boolean =>
  type !== undefined &&
  Object.values(PAY_DEPOSIT_VENUES).some(
    (venue) => venue.transactionType === type,
  );

/** The Venue's MetaMask Pay deposit config, or nothing for a Venue that takes
 * no MetaMask Pay deposits. */
export const findPayDepositVenue = (
  venueId: PredictVenueId,
): PayDepositVenue | undefined =>
  Object.hasOwn(PAY_DEPOSIT_VENUES, venueId)
    ? PAY_DEPOSIT_VENUES[venueId]
    : undefined;
