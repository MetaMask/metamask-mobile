import type { OrderFill } from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import type { TradeMarker } from '../../Charts/AdvancedChart/AdvancedChart.types';

const isLiquidation = (fill: OrderFill): boolean =>
  Boolean(fill.liquidation) || fill.orderType === 'liquidation';

// orderId is only unique within a provider.
const orderKey = (fill: OrderFill): string =>
  fill.providerId ? `${fill.providerId}:${fill.orderId}` : fill.orderId;

/**
 * B / S chart pills for the user's fills: one pill per order (an order filled
 * in several pieces gets a single pill at its first fill), liquidations left out.
 */
export function getFillMarkers(fills: readonly OrderFill[]): TradeMarker[] {
  const firstFillByOrder = new Map<string, OrderFill>();
  for (const fill of fills) {
    if (isLiquidation(fill)) continue;
    const key = orderKey(fill);
    const first = firstFillByOrder.get(key);
    if (!first || fill.timestamp < first.timestamp) {
      firstFillByOrder.set(key, fill);
    }
  }
  return [...firstFillByOrder.entries()].map(([key, fill]) => {
    // REST fills say 'buy' / 'sell'; HyperLiquid live fills keep the raw 'B' / 'A'.
    const isBuy = fill.side === 'buy' || fill.side === 'B';
    return {
      id: key,
      time: fill.timestamp,
      intent: isBuy ? 'enter' : 'exit',
      label: strings(
        isBuy
          ? 'asset_overview.fill_buy_label'
          : 'asset_overview.fill_sell_label',
      ),
    };
  });
}
