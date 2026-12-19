import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import type { PerpsProviderType } from '@metamask/perps-controller';
import {
  selectPerpsOrderProvider,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { PROVIDER_DISPLAY_INFO } from '../components/PerpsProviderSelector/PerpsProviderSelector.constants';
import { groupRowsByExchange } from '../utils/perpsExchangeGroups';

/**
 * Scope a close-all or cancel-all sheet to one exchange. The first venue is
 * derived while rendering, so a sheet that opens before its rows arrive picks
 * one on the same render they appear. Once the user picks a venue it stays
 * pinned, even if that venue's last row disappears mid-sheet.
 *
 * @param rows - Positions or orders the sheet lists.
 * @returns Exchange groups, the selected venue and the rows scoped to it.
 */
export function usePerpsBatchExchange<
  TRow extends { providerId?: PerpsProviderType },
>(rows: TRow[]) {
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
  const [pinnedProviderId, setPinnedProviderId] = useState<PerpsProviderType>();
  // Pin the first venue seen while rendering; a state update in render
  // restarts the render before commit, so no frame shows an empty scope.
  if (pinnedProviderId === undefined && firstVenue !== undefined) {
    setPinnedProviderId(firstVenue);
  }
  const selectedProviderId = pinnedProviderId ?? firstVenue;
  const scopedRows = useMemo(
    () =>
      exchangeGroups.find((group) => group.providerId === selectedProviderId)
        ?.items ?? [],
    [exchangeGroups, selectedProviderId],
  );
  const exchangeOptions = useMemo(
    () =>
      exchangeGroups.map((group) => ({
        providerId: group.providerId,
        count: group.items.length,
      })),
    [exchangeGroups],
  );

  return {
    exchangeGroups,
    selectedProviderId,
    setSelectedProviderId: setPinnedProviderId,
    scopedRows,
    hasSeveralExchanges: exchangeGroups.length > 1,
    selectedExchangeLabel: selectedProviderId
      ? PROVIDER_DISPLAY_INFO[selectedProviderId].name
      : undefined,
    exchangeOptions,
  };
}
