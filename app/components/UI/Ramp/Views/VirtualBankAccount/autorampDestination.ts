import {
  getDefaultAutorampDestination,
  type AutorampDestination,
} from '@metamask/ramps-controller';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';

/**
 * CAIP-2 ids of the chains an autoramp can deliver to, keyed by the chain name
 * MoonPay uses. Core types a destination's `blockchain` as a plain string, so
 * this map is the one place a new delivery chain must be added.
 */
const MONAD_CAIP2 = {
  Monad: 'eip155:143',
} satisfies Record<string, string>;

export interface AutorampAnalyticsDestination {
  currency_destination_symbol: string;
  token_chain_id: string;
}

/**
 * Destination of a VBA autoramp for a source fiat. Core owns the per-fiat
 * policy, so mobile carries no fiat to token table of its own.
 *
 * @param currency - Currency of the market serving the user.
 * @returns The destination to send in the create body.
 */
export const getVbaAutorampDestination = (
  currency: VbaSourceCurrency,
): AutorampDestination => getDefaultAutorampDestination(currency);

/**
 * Analytics fields naming the token an autoramp funds. The names and shape are
 * the ones the events already send; only the values follow the destination.
 *
 * @param destination - Token and chain the autoramp delivers to.
 * @returns `currency_destination_symbol` and `token_chain_id` for analytics.
 */
export const getAutorampAnalyticsDestination = (
  destination: AutorampDestination,
): AutorampAnalyticsDestination => ({
  currency_destination_symbol: destination.token,
  token_chain_id:
    MONAD_CAIP2[destination.blockchain as keyof typeof MONAD_CAIP2],
});
