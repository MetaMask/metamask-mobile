import type { ClobHeaders } from '../types';
import type { ProtocolRelayerOrder } from './orderCodec';
import { POLYMARKET_V2_PROTOCOL } from './definitions';
import {
  fetchClobOrderStatus,
  isTerminalOrderStatus,
  isUnconfirmedInsertStatus,
  submitProtocolClobOrder,
} from './transport';

jest.mock('../utils', () => ({
  getPolymarketEndpoints: jest.fn(() => ({
    CLOB_RELAYER: 'https://predict.api.cx.metamask.io',
  })),
}));

const mockFetch = jest.fn();
global.fetch = mockFetch;

const headers: ClobHeaders = {
  POLY_ADDRESS: '0x1111111111111111111111111111111111111111',
  POLY_SIGNATURE: 'sig',
  POLY_TIMESTAMP: '1',
  POLY_API_KEY: 'key',
  POLY_PASSPHRASE: 'pass',
};

const clobOrder = {
  owner: 'owner',
  orderType: 'FOK',
  order: {
    salt: 1,
    side: 'BUY',
  },
} as ProtocolRelayerOrder;

describe('polymarket protocol transport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('adds the CLOB v2 routing header', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        success: true,
      }),
    });

    await submitProtocolClobOrder({
      protocol: POLYMARKET_V2_PROTOCOL,
      headers,
      clobOrder,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://predict.api.cx.metamask.io/order',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Clob-Version': '2' }),
      }),
    );
  });

  it('adds JSON content type for CLOB order upload body', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        success: true,
      }),
    });

    await submitProtocolClobOrder({
      protocol: POLYMARKET_V2_PROTOCOL,
      headers,
      clobOrder,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://predict.api.cx.metamask.io/order',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('normalizes relay errors into the existing result shape', async () => {
    mockFetch.mockRejectedValue(new Error('boom'));

    await expect(
      submitProtocolClobOrder({
        protocol: POLYMARKET_V2_PROTOCOL,
        headers,
        clobOrder,
      }),
    ).resolves.toEqual({
      success: false,
      error: 'Failed to submit CLOB order: boom',
    });
  });

  describe('CLOB order status helpers', () => {
    it.each([
      ['delayed', true],
      ['UNMATCHED', true],
      ['matched', false],
      ['live', false],
      ['', false],
      [undefined, false],
    ])('treats insert status %j as unconfirmed: %s', (status, expected) => {
      expect(isUnconfirmedInsertStatus(status)).toBe(expected);
    });

    it.each([
      ['MATCHED', true],
      ['CANCELED', true],
      ['CANCELED_MARKET_RESOLVED', true],
      ['INVALID', true],
      ['LIVE', false],
      ['delayed', false],
      [undefined, false],
    ])('treats order status %j as terminal: %s', (status, expected) => {
      expect(isTerminalOrderStatus(status)).toBe(expected);
    });

    it('fetches order status from the protocol CLOB host with L2 headers', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          id: 'order-123',
          status: 'MATCHED',
          size_matched: '100',
          price: '0.4',
        }),
      });

      const result = await fetchClobOrderStatus({
        clobBaseUrl: POLYMARKET_V2_PROTOCOL.transport.clobBaseUrl,
        orderId: 'order-123',
        headers,
      });

      expect(result).toEqual({
        id: 'order-123',
        status: 'MATCHED',
        size_matched: '100',
        price: '0.4',
      });
      expect(mockFetch).toHaveBeenCalledWith(
        `${POLYMARKET_V2_PROTOCOL.transport.clobBaseUrl}/data/order/order-123`,
        expect.objectContaining({ method: 'GET', headers }),
      );
    });

    it('returns null when CLOB returns 404 for an order', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
      });

      await expect(
        fetchClobOrderStatus({
          clobBaseUrl: POLYMARKET_V2_PROTOCOL.transport.clobBaseUrl,
          orderId: 'order-404',
          headers,
        }),
      ).resolves.toBeNull();
    });

    it('throws when CLOB returns a non-404 error status', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      await expect(
        fetchClobOrderStatus({
          clobBaseUrl: POLYMARKET_V2_PROTOCOL.transport.clobBaseUrl,
          orderId: 'order-500',
          headers,
        }),
      ).rejects.toThrow('Failed to fetch CLOB order status (HTTP 500)');
    });
  });
});
