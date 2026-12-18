import type { QueryClient } from '@tanstack/react-query';

import Engine from '../../../../core/Engine';
import {
  planAdmittedMoneyAccountLink,
  readMoneyAccountPositions,
  resolveAdmittedDualLink,
  type AdmittedMoneyAccountLinkPlan,
} from '../../../../core/Engine/controllers/card-controller/utils/moneyAccountVaultApprovals';
import { MoneyAccountApiDataServiceQueryKeys } from '../../Money/queryKeys';
import type { MoneyVaultPositionLike } from '../../Money/utils/moneyVaultState';

/**
 * Picks the funded vault for an admitted new link.
 * A fresh cache is reused. A missing or invalidated cache is fetched.
 * Closed admission stays on one token and does not read positions.
 */
export async function selectAdmittedMoneyAccountLink({
  address,
  queryClient,
  baseVaultAddress,
  premiumVaultAddress,
  resolveCardOrangeWork,
}: {
  address: string;
  queryClient?: QueryClient | null;
  baseVaultAddress?: string;
  premiumVaultAddress?: string;
  resolveCardOrangeWork?: (request: { work: string }) => Promise<boolean>;
}): Promise<AdmittedMoneyAccountLinkPlan> {
  const positionsKey = [
    MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
    address.toLowerCase(),
  ];
  const query = queryClient?.getQueryCache().find({ queryKey: positionsKey });
  const cached = (
    query?.state.data as { positions?: MoneyVaultPositionLike[] } | undefined
  )?.positions;
  const known =
    cached !== undefined && !query?.state.isInvalidated ? cached : undefined;
  const cachedPlan = await resolveAdmittedDualLink({
    resolveCardOrangeWork,
    positions: known,
    baseVaultAddress,
    premiumVaultAddress,
  });
  if (cachedPlan.kind !== 'defer' || known !== undefined) {
    return cachedPlan;
  }

  const read = await readMoneyAccountPositions({
    cached: undefined,
    fetchPositions: async () => {
      const response = await Engine.controllerMessenger.call(
        'MoneyAccountApiDataService:fetchPositions',
        address,
      );
      return response.positions;
    },
  });
  if (read.kind !== 'ready') {
    return { kind: 'defer', reason: 'positions_unavailable' };
  }
  queryClient?.setQueryData(positionsKey, { positions: read.positions });
  return planAdmittedMoneyAccountLink({
    positions: read.positions,
    baseVaultAddress,
    premiumVaultAddress,
  });
}
