import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import type { PerpsProviderType } from '@metamask/perps-controller';
import {
  selectPerpsOrderProvider,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { groupRowsByExchange } from '../utils/perpsExchangeGroups';

/** Pin the first confirmed venue even if its last row disappears mid-sheet. */
export function usePerpsBatchExchange<
  T extends { providerId?: PerpsProviderType },
>(rows: T[]) {
  const mode = useSelector(selectPerpsProvider);
  const route = useSelector(selectPerpsOrderProvider);
  const exchangeGroups = useMemo(
    () =>
      groupRowsByExchange(
        rows,
        mode === PROVIDER_CONFIG.AggregatedProvider ? null : route,
      ),
    [rows, mode, route],
  );
  const firstVenue = exchangeGroups[0]?.providerId;
  const [selectedProviderId, setSelectedExchange] = useState(firstVenue);
  useEffect(() => {
    if (firstVenue) setSelectedExchange((previous) => previous ?? firstVenue);
  }, [firstVenue]);
  const scopedRows = useMemo(
    () =>
      exchangeGroups.find((group) => group.providerId === selectedProviderId)
        ?.items ?? [],
    [exchangeGroups, selectedProviderId],
  );
  return {
    exchangeGroups,
    selectedProviderId,
    setSelectedExchange,
    scopedRows,
  };
}
