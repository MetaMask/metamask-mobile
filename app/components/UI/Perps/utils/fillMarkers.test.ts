import type { OrderFill } from '@metamask/perps-controller';
import { getFillMarkers } from './fillMarkers';

const fill = (overrides: Partial<OrderFill>): OrderFill => ({
  orderId: 'o1',
  symbol: 'BTC',
  side: 'buy',
  size: '1',
  price: '100',
  direction: 'Open Long',
  fee: '0',
  feeToken: 'USDC',
  timestamp: 1000,
  ...overrides,
});

describe('getFillMarkers', () => {
  it('treats HyperLiquid live sides (B / A) as buy / sell', () => {
    const markers = getFillMarkers([
      fill({ orderId: 'o1', side: 'B', timestamp: 1000 }),
      fill({ orderId: 'o2', side: 'A', timestamp: 2000 }),
    ]);

    expect(markers.map((m) => m.label)).toEqual(['B', 'S']);
  });

  it('maps a buy to a B pill and a sell to an S pill', () => {
    const markers = getFillMarkers([
      fill({ orderId: 'o1', side: 'buy', timestamp: 1000 }),
      fill({ orderId: 'o2', side: 'sell', timestamp: 2000 }),
    ]);

    expect(markers).toEqual([
      { id: 'o1', time: 1000, intent: 'enter', label: 'B' },
      { id: 'o2', time: 2000, intent: 'exit', label: 'S' },
    ]);
  });

  it('shows one pill per order at its first fill', () => {
    const markers = getFillMarkers([
      fill({ orderId: 'o1', fillId: 'a', timestamp: 3000 }),
      fill({ orderId: 'o1', fillId: 'b', timestamp: 1000 }),
      fill({ orderId: 'o1', fillId: 'c', timestamp: 2000 }),
    ]);

    expect(markers).toEqual([
      { id: 'o1', time: 1000, intent: 'enter', label: 'B' },
    ]);
  });

  it('keeps the same order id from different providers apart', () => {
    const markers = getFillMarkers([
      fill({ orderId: 'o1', providerId: 'hyperliquid' }),
      fill({ orderId: 'o1', providerId: 'lighter' }),
    ]);

    expect(markers).toHaveLength(2);
  });

  it('leaves out liquidation fills', () => {
    const markers = getFillMarkers([
      fill({
        orderId: 'o1',
        liquidation: { markPx: '90', method: 'market' },
      }),
      fill({ orderId: 'o2', orderType: 'liquidation' }),
      fill({ orderId: 'o3', side: 'sell' }),
    ]);

    expect(markers.map((m) => m.id)).toEqual(['o3']);
  });
});
