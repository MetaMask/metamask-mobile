import type {
  PriceUpdate,
  SubscribePricesParams,
} from '@metamask/perps-controller';

/**
 * Price rows reach every price registration through shared caches: the
 * aggregated provider re-sends each venue's last row, and another
 * registration's venue stream may have written it. A row belongs to the first
 * registration that receives it, since a venue delivers its own tick to the
 * registration that opened it before any other registration's batch can
 * re-send it. The controller shares one stream between subscriptions with the
 * same parameters, so the registration is named by those parameters.
 */
const rowSources = new WeakMap<PriceUpdate, string>();

/**
 * The registration a price subscription belongs to, matching how the
 * controller keys its shared streams.
 *
 * @param params - The subscription's parameters.
 * @returns The registration key.
 */
export const getPriceRegistrationKey = (
  params: Pick<
    SubscribePricesParams,
    'symbols' | 'includeMarketData' | 'includeOrderBook'
  >,
): string =>
  JSON.stringify({
    symbols: params.symbols.map(String).sort(),
    includeMarketData: params.includeMarketData,
    includeOrderBook: params.includeOrderBook,
  });

/**
 * Record a registration as the source of the rows it is the first to receive.
 *
 * @param registrationKey - The receiving registration.
 * @param rows - The delivered rows.
 */
export const claimPriceRows = (
  registrationKey: string,
  rows: readonly PriceUpdate[],
): void => {
  for (const row of rows) {
    if (!rowSources.has(row)) {
      rowSources.set(row, registrationKey);
    }
  }
};

/**
 * Whether a row came from the registration's own venue stream rather than
 * another registration's cached price.
 *
 * @param registrationKey - The registration.
 * @param row - A row it received and claimed.
 * @returns True when the registration was the first to receive the row.
 */
export const isPriceRowFrom = (
  registrationKey: string,
  row: PriceUpdate,
): boolean => rowSources.get(row) === registrationKey;
