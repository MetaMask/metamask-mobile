import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  PERPS_CONSTANTS,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  FEE_QUOTE_MAX_ATTEMPTS,
  FEE_QUOTE_RETRY_DELAY_MS,
  waitForRetry,
} from '../utils/feeQuoteRetry';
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
 * Loads the maker and taker fee rate each default-exchange venue charges.
 * A venue whose quote fails after the bounded retries is logged and marked
 * unavailable, so its fee shows that explicit state rather than a missing
 * marker that reads as loading. The quotes are per account (each venue
 * prices the selected wallet's own tier), so a switch re-quotes every venue.
 *
 * @returns Fee quotes keyed by venue, filled in as each venue responds.
 */
export function usePerpsExchangeFees(): PerpsExchangeFees {
  const [fees, setFees] = useState<PerpsExchangeFees>({});
  const evmAccount = useSelector(selectSelectedAccountGroupEvmInternalAccount);
  const selectedAddress = evmAccount?.address;

  useEffect(() => {
    let cancelled = false;

    const quoteVenue = async (
      providerId: PerpsProviderType,
    ): Promise<PerpsExchangeFeeQuote> => {
      let lastError: unknown;
      for (let attempt = 0; attempt < FEE_QUOTE_MAX_ATTEMPTS; attempt++) {
        if (cancelled) {
          return {};
        }
        try {
          const [maker, taker] = await Promise.all([
            Engine.context.PerpsController.calculateFees({
              orderType: 'market',
              symbol: PERPS_EXCHANGE_FEE_SYMBOL,
              providerId,
              isMaker: true,
            }),
            Engine.context.PerpsController.calculateFees({
              orderType: 'market',
              symbol: PERPS_EXCHANGE_FEE_SYMBOL,
              providerId,
              isMaker: false,
            }),
          ]);
          return { maker: maker.feeRate, taker: taker.feeRate };
        } catch (error) {
          lastError = error;
          // A quote can fail while the venue's account or signer is still
          // becoming ready; wait and try again within the bounded budget.
          if (attempt + 1 < FEE_QUOTE_MAX_ATTEMPTS) {
            await waitForRetry(FEE_QUOTE_RETRY_DELAY_MS);
          }
        }
      }
      Logger.error(ensureError(lastError, 'usePerpsExchangeFees.loadFees'), {
        tags: { feature: PERPS_CONSTANTS.FeatureName },
        context: {
          name: 'usePerpsExchangeFees.loadFees',
          data: { providerId },
        },
      });
      return { unavailable: true };
    };

    const loadFees = async (): Promise<void> => {
      const quotes = await Promise.all(
        PERPS_DEFAULT_EXCHANGE_IDS.map(
          async (providerId) =>
            [providerId, await quoteVenue(providerId)] as const,
        ),
      );

      if (!cancelled) {
        setFees(Object.fromEntries(quotes) as PerpsExchangeFees);
      }
    };

    loadFees().catch(() => undefined);

    return (): void => {
      cancelled = true;
    };
  }, [selectedAddress]);

  return fees;
}
