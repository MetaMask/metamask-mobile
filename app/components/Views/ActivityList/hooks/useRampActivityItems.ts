/**
 * Maps ramp orders into the shared `ActivityListItem` shape for the unified
 * Activity list. Merges legacy Redux FiatOrder[] with v2 RampsController
 * RampsOrder[] via mergeDisplayOrders, then maps each source natively —
 * no RampsOrder → FiatOrder conversion.
 */
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RampsOrder } from '@metamask/ramps-controller';
import { getOrders } from '../../../../reducers/fiatOrders';
import type { FiatOrder } from '../../../../reducers/fiatOrders/types';
import { useRampsOrders } from '../../../UI/Ramp/hooks/useRampsOrders';
import { mergeDisplayOrders } from '../../../UI/Ramp/utils/displayOrder';
import {
  mapRampOrder,
  mapRampsOrder,
  type ActivityListItem,
} from '../../../../util/activity-adapters';

/**
 * Indexes v2 orders by both `providerOrderId` and controller `id` once per
 * list instead of scanning per display order. First match wins, matching the
 * `.find(...)` scan this replaces.
 */
function indexV2OrdersById(v2Orders: RampsOrder[]): Map<string, RampsOrder> {
  const byId = new Map<string, RampsOrder>();
  for (const order of v2Orders) {
    if (order.providerOrderId && !byId.has(order.providerOrderId)) {
      byId.set(order.providerOrderId, order);
    }
    if (order.id && !byId.has(order.id)) {
      byId.set(order.id, order);
    }
  }
  return byId;
}

function useRampActivityItemPairs(): { id: string; item: ActivityListItem }[] {
  const legacyOrders = useSelector(getOrders);
  const { orders: v2Orders } = useRampsOrders();

  return useMemo(() => {
    const displayOrders = mergeDisplayOrders(legacyOrders, v2Orders);
    const legacyById = new Map(
      legacyOrders.map((order: FiatOrder) => [order.id, order]),
    );
    const v2OrdersById = indexV2OrdersById(v2Orders);
    const result: { id: string; item: ActivityListItem }[] = [];

    for (const displayOrder of displayOrders) {
      if (displayOrder.source === 'legacy') {
        const legacyOrder = legacyById.get(displayOrder.id);
        if (!legacyOrder) {
          continue;
        }
        const item = mapRampOrder({ order: legacyOrder });
        if (item) {
          result.push({ id: legacyOrder.id, item });
        }
        continue;
      }

      const v2Order = v2OrdersById.get(displayOrder.id);
      if (!v2Order) {
        continue;
      }
      const item = mapRampsOrder({ order: v2Order });
      if (item) {
        result.push({ id: displayOrder.id, item });
      }
    }

    return result;
  }, [legacyOrders, v2Orders]);
}

// TODO: Replace these with @metamak/client-utils mapRampsOrder

export function useRampActivityItems(): ActivityListItem[] {
  const pairs = useRampActivityItemPairs();
  return useMemo(() => pairs.map(({ item }) => item), [pairs]);
}

export function useRampActivityItemsById(): Map<string, ActivityListItem> {
  const pairs = useRampActivityItemPairs();
  return useMemo(
    () => new Map(pairs.map(({ id, item }) => [id.toLowerCase(), item])),
    [pairs],
  );
}
