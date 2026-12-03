import {
  KnownCaipNamespace,
  toCaipChainId,
  type CaipChainId,
} from '@metamask/utils';
import { KALSHI_VENUE_CHAIN_ID } from '../../../../../../util/activity-adapters';
import { BASE_DEPOSIT_NETWORK } from '../../../config/depositEnvironment';
import type { PredictVenueId } from '../../../types';

/**
 * The `chainId` each Venue's Activity carries in shared Activity. Kalshi has
 * no chain, so its rows use a venue key that only keys the details source,
 * never Polygon or any real chain. A Venue without an entry has no Activity
 * in shared Activity yet.
 */
const VENUE_ACTIVITY_CHAIN_IDS: ReadonlyMap<string, CaipChainId> = new Map([
  ['kalshi', KALSHI_VENUE_CHAIN_ID],
]);

/**
 * The chain each Venue's deposits are sent on. A deposit is a wallet
 * transaction, so its row keeps this real chain for explorer links.
 */
const VENUE_FUNDING_CHAIN_IDS: ReadonlyMap<string, CaipChainId> = new Map([
  [
    'kalshi',
    toCaipChainId(
      KnownCaipNamespace.Eip155,
      String(BASE_DEPOSIT_NETWORK.chainId),
    ),
  ],
]);

export const getVenueActivityChainId = (
  venueId: PredictVenueId | undefined,
): CaipChainId | undefined =>
  venueId === undefined ? undefined : VENUE_ACTIVITY_CHAIN_IDS.get(venueId);

export const getVenueFundingChainId = (
  venueId: PredictVenueId | undefined,
): CaipChainId | undefined =>
  venueId === undefined ? undefined : VENUE_FUNDING_CHAIN_IDS.get(venueId);
