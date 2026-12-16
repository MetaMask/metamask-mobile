import { useEffect, useRef, useState } from 'react';
import {
  PERPS_CONSTANTS,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import {
  getStreamManagerInstance,
  usePerpsStream,
  type PerpsStreamManager,
} from '../providers/PerpsStreamManager';
import {
  PERPS_DEFAULT_EXCHANGE_IDS,
  PERPS_EXCHANGE_FEE_SYMBOL,
} from '../utils/defaultExchangeStats';

export interface PerpsExchangeFeeQuote {
  maker?: number;
  taker?: number;
  /**
   * The venue's quote could not be read. The fee is unknown — never zero —
   * so the UI shows its explicit unavailable state instead of presenting a
   * rate or a zero.
   */
  unavailable?: boolean;
}

export type PerpsExchangeFees = Partial<
  Record<PerpsProviderType, PerpsExchangeFeeQuote>
>;

/**
 * Loads the maker and taker fee rate each default-exchange venue charges for
 * the selected account, through core's fee-rates stream: one subscription per
 * venue, re-read by core on the account's own fills, an account switch, a
 * Rewards change or a trading-fee-grant expiry, with the last rates staying
 * current while a re-read is in flight. A venue whose read fails before it
 * ever quoted is marked unavailable — the fee is unknown, never zero — so the
 * UI shows that explicit state rather than a missing marker that reads as
 * loading.
 *
 * @returns Fee quotes keyed by venue, filled in as each venue responds.
 */
export function usePerpsExchangeFees(): PerpsExchangeFees {
  const [fees, setFees] = useState<PerpsExchangeFees>({});
  const stream = usePerpsStream();
  // Only the fee-rates channel identifies the subscription: the stream
  // manager itself may be rebuilt without the channel changing. Typed
  // partial: an E2E mock manager may predate this channel.
  const contextFeeRates = (stream as Partial<PerpsStreamManager>).feeRates;
  // Venues whose unquoted failure has been logged, so core's re-read
  // attempts do not turn into repeated error reports per venue.
  const loggedUnquotedErrors = useRef(new Set<PerpsProviderType>());

  useEffect(() => {
    let cancelled = false;

    // The context manager may not carry a fee-rates channel (e.g. an E2E
    // mock built before this channel existed): fall back to the real
    // singleton's channel, whose controller guard reports a missing method
    // as a failed read. A manager with neither marks every venue
    // unavailable, so the UI never shows a zero.
    const feeRatesChannel =
      contextFeeRates ??
      (getStreamManagerInstance() as Partial<PerpsStreamManager>).feeRates;
    if (
      !feeRatesChannel ||
      typeof feeRatesChannel.subscribeToFeeRates !== 'function'
    ) {
      setFees(
        Object.fromEntries(
          PERPS_DEFAULT_EXCHANGE_IDS.map((providerId) => [
            providerId,
            { unavailable: true },
          ]),
        ) as PerpsExchangeFees,
      );
      return;
    }

    const unsubscribes = PERPS_DEFAULT_EXCHANGE_IDS.map((providerId) =>
      feeRatesChannel.subscribeToFeeRates({
        symbol: PERPS_EXCHANGE_FEE_SYMBOL,
        providerId,
        callback: (rates) => {
          if (cancelled) {
            return;
          }
          if (rates === null) {
            // The stream moved to another provider or account: the quoted
            // rates belong to the previous context.
            loggedUnquotedErrors.current.delete(providerId);
            setFees((previous) => {
              if (previous[providerId] === undefined) {
                return previous;
              }
              const next = { ...previous };
              delete next[providerId];
              return next;
            });
            return;
          }
          loggedUnquotedErrors.current.delete(providerId);
          setFees((previous) => ({
            ...previous,
            [providerId]: {
              maker: rates.maker.feeRate,
              taker: rates.taker.feeRate,
            },
          }));
        },
        onError: (error) => {
          if (cancelled) {
            return;
          }
          setFees((previous) => {
            if (previous[providerId] !== undefined) {
              // A quoted fee stays up (core keeps the last rates current
              // while it re-reads), and an already unavailable venue stays
              // unavailable.
              return previous;
            }
            // Nothing quoted yet: the venue's fee is unknown, not zero.
            return { ...previous, [providerId]: { unavailable: true } };
          });
          if (!loggedUnquotedErrors.current.has(providerId)) {
            loggedUnquotedErrors.current.add(providerId);
            Logger.error(ensureError(error, 'usePerpsExchangeFees.stream'), {
              tags: { feature: PERPS_CONSTANTS.FeatureName },
              context: {
                name: 'usePerpsExchangeFees.stream',
                data: { providerId },
              },
            });
          }
        },
      }),
    );

    return () => {
      cancelled = true;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [contextFeeRates]);

  return fees;
}
