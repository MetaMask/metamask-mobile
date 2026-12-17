import { useCallback, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { getAutorampDepositRailReadiness } from '@metamask/ramps-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { selectVbaCustomerAbilities } from '../../../../../../selectors/rampsController';
import type { VbaSourceCurrency } from '../../../../../../util/region/getVbaSourceCurrency';
import { getVbaAutorampDestination } from '../autorampDestination';
import { hasDestinationDelegation } from '../autorampDelegation';

export interface VbaAutorampAvailability {
  /** The abilities fetch for this check is still in flight. */
  isLoading: boolean;
  /** The standing delegation does not cover the destination, or abilities do not offer it. */
  isUnavailable: boolean;
}

/**
 * Whether account setup can proceed for the market's destination: its standing
 * delegation must cover it, and the MoonPay customer's abilities must offer it.
 * Abilities are read from memory; when `shouldCheck` is set and none are
 * loaded, they are fetched once per focus, since they are not persisted across
 * app restarts. Loading lasts until the fetch lands. A failed fetch, or no
 * network, reports available so callers keep their usual behavior unless the
 * delegation already rules the destination out.
 *
 * @param shouldCheck - The caller needs the answer now.
 * @param sourceCurrency - Currency of the market serving the user.
 */
export const useVbaAutorampAvailability = (
  shouldCheck: boolean,
  sourceCurrency: VbaSourceCurrency | undefined,
): VbaAutorampAvailability => {
  const abilities = useSelector(selectVbaCustomerAbilities);
  const networkTier = useNetworkTier();
  // Set once a fetch fails, so a failure shows the card instead of hiding it.
  const [hasFetchFailed, setHasFetchFailed] = useState(false);
  const isFetchingRef = useRef(false);

  const needsFetch =
    shouldCheck &&
    Boolean(sourceCurrency) &&
    abilities === null &&
    networkTier !== 'NONE';

  useFocusEffect(
    useCallback(() => {
      if (!needsFetch || isFetchingRef.current) {
        return undefined;
      }
      isFetchingRef.current = true;
      setHasFetchFailed(false);
      Engine.context.RampsController.refreshCustomerAbilities()
        .catch((error) => {
          setHasFetchFailed(true);
          Logger.error(error as Error, {
            tags: { feature: 'money-home' },
            context: { name: 'useVbaAutorampAvailability', data: {} },
          });
        })
        .finally(() => {
          isFetchingRef.current = false;
        });
      return undefined;
    }, [needsFetch]),
  );

  if (!shouldCheck || !sourceCurrency) {
    return { isLoading: needsFetch && !hasFetchFailed, isUnavailable: false };
  }
  const destination = getVbaAutorampDestination(sourceCurrency);
  if (!hasDestinationDelegation(destination)) {
    return { isLoading: false, isUnavailable: true };
  }
  if (!abilities) {
    return { isLoading: needsFetch && !hasFetchFailed, isUnavailable: false };
  }
  return {
    isLoading: false,
    isUnavailable:
      getAutorampDepositRailReadiness(
        abilities,
        sourceCurrency,
        destination,
      ) === 'unavailable',
  };
};
