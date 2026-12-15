import {
  getDefaultAutorampDestination,
  type AutorampDestination,
} from '@metamask/ramps-controller';
import Logger from '../../../../../util/Logger';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';

/**
 * CAIP-2 ids of the chains an autoramp can deliver to, keyed by the chain name
 * MoonPay uses. Core types a destination's `blockchain` as a plain string, so
 * this map is the one place a new delivery chain must be added.
 */
const MONAD_CAIP2: Readonly<Record<string, string>> = {
  Monad: 'eip155:143',
};

export interface AutorampAnalyticsDestination {
  currency_destination_symbol: string;
  /** Absent when the destination names a chain this module has no CAIP-2 id for. */
  token_chain_id?: string;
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
 * the ones the events already send; only the values follow the destination. A
 * chain with no CAIP-2 entry is logged and its property omitted, so callers
 * send no chain rather than the wrong one.
 *
 * @param destination - Token and chain the autoramp delivers to.
 * @returns `currency_destination_symbol` and, when known, `token_chain_id`.
 */
export const getAutorampAnalyticsDestination = (
  destination: AutorampDestination,
): AutorampAnalyticsDestination => {
  const tokenChainId = MONAD_CAIP2[destination.blockchain];
  if (!tokenChainId) {
    Logger.error(
      new Error('Autoramp destination names an unmapped blockchain'),
      {
        tags: { feature: 'vba-onboarding' },
        context: {
          name: 'getAutorampAnalyticsDestination',
          data: { blockchain: destination.blockchain },
        },
      },
    );
    return { currency_destination_symbol: destination.token };
  }
  return {
    currency_destination_symbol: destination.token,
    token_chain_id: tokenChainId,
  };
};
