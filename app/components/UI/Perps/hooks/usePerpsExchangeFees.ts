import { useEffect, useState } from 'react';
import {
  PERPS_CONSTANTS,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import {
  PERPS_DEFAULT_EXCHANGE_IDS,
  PERPS_EXCHANGE_FEE_SYMBOL,
} from '../utils/defaultExchangeStats';

export interface PerpsExchangeFeeQuote {
  maker?: number;
  taker?: number;
}

export type PerpsExchangeFees = Partial<
  Record<PerpsProviderType, PerpsExchangeFeeQuote>
>;

/**
 * Loads the maker and taker fee rate each default-exchange venue charges.
 * A venue whose quote fails is logged and gets an empty quote, so its fee
 * shows the missing marker.
 *
 * @returns Fee quotes keyed by venue, filled in as each venue responds.
 */
export function usePerpsExchangeFees(): PerpsExchangeFees {
  const [fees, setFees] = useState<PerpsExchangeFees>({});

  useEffect(() => {
    let cancelled = false;

    const loadFees = async (): Promise<void> => {
      const quotes = await Promise.all(
        PERPS_DEFAULT_EXCHANGE_IDS.map(async (providerId) => {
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
            return [
              providerId,
              { maker: maker.feeRate, taker: taker.feeRate },
            ] as const;
          } catch (error) {
            Logger.error(ensureError(error, 'usePerpsExchangeFees.loadFees'), {
              tags: { feature: PERPS_CONSTANTS.FeatureName },
              context: {
                name: 'usePerpsExchangeFees.loadFees',
                data: { providerId },
              },
            });
            return [providerId, {}] as const;
          }
        }),
      );

      if (!cancelled) {
        setFees(Object.fromEntries(quotes) as PerpsExchangeFees);
      }
    };

    loadFees().catch(() => undefined);

    return (): void => {
      cancelled = true;
    };
  }, []);

  return fees;
}
