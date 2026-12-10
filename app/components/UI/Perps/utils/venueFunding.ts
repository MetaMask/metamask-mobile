import { PROVIDER_CONFIG } from '../constants/perpsConfig';

/**
 * Venues that trade from their own balance and have no deposit-with-order
 * transaction.
 *
 * @param providerId - The venue an order is routed to.
 * @returns Whether the order is funded from the venue balance.
 */
export const isVenueBalanceFunded = (
  providerId?: string | null,
): providerId is typeof PROVIDER_CONFIG.LighterProvider =>
  providerId === PROVIDER_CONFIG.LighterProvider;
