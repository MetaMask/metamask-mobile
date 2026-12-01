import type {
  PackPartnerBuybackOperation,
  PackPartnerPackOperation,
} from './types/packPartner';

/**
 * Workflow journal of the PackPartner provider. Owned cards and buyback
 * offers are server reads owned by `PackPartnerDataService`; only the
 * operations this device started are kept here, so they can be resumed.
 */
// State-bearing shapes must be type aliases to satisfy `Json`.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerState = {
  /** Pack purchases, keyed by Solana address, then memo. */
  operations: Record<string, Record<string, PackPartnerPackOperation>>;
  /** Opening memo by account and mint, independent of reveal retention. */
  openingMemos?: Record<string, Record<string, string>>;
  /** Manual buybacks, keyed by Solana address, then mint. */
  sales: Record<string, Record<string, PackPartnerBuybackOperation>>;
};

/**
 * Empty Pack Partner state.
 *
 * @returns A new default state.
 */
export const getDefaultPackPartnerState = (): PackPartnerState => ({
  operations: {},
  sales: {},
});
