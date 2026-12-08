import type { ClobHeaders } from '../types';
import type { ProtocolRelayerOrder } from './orderCodec';
import { POLYMARKET_V2_PROTOCOL } from './definitions';
import {
  fetchClobOrderStatus,
  isDelayedClobOrderStatus,
  isUnfilledClobOrderStatus,
  submitProtocolClobOrder,
} from './transport';

jest.mock('../utils', () => ({
  getPolymarketEndpoints: jest.fn(() => ({
    CLOB_ENDPOINT: 'https://clob.polymarket.com',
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
    it('identifies delayed status case-insensitively', () => {
      expect(isDelayedClobOrderStatus('delayed')).toBe(true);
      expect(isDelayedClobOrderStatus('DELAYED')).toBe(true);
      expect(isDelayedClobOrderStatus('matched')).toBe(false);
      expect(isDelayedClobOrderStatus(undefined)).toBe(false);
    });

    it('identifies unfilled terminal statuses case-insensitively', () => {
      expect(isUnfilledClobOrderStatus('unmatched')).toBe(true);
      expect(isUnfilledClobOrderStatus('CANCELED')).toBe(true);
      expect(isUnfilledClobOrderStatus('cancelled')).toBe(true);
      expect(isUnfilledClobOrderStatus('CANCELED_MARKET_RESOLVED')).toBe(true);
      expect(isUnfilledClobOrderStatus('invalid')).toBe(true);
      expect(isUnfilledClobOrderStatus('expired')).toBe(true);
      expect(isUnfilledClobOrderStatus('matched')).toBe(false);
      expect(isUnfilledClobOrderStatus('delayed')).toBe(false);
      expect(isUnfilledClobOrderStatus(undefined)).toBe(false);
    });

    it('fetches order status from CLOB_ENDPOINT with normalized L2 headers', async () => {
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
        'https://clob.polymarket.com/data/order/order-123',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'POLY-ADDRESS': headers.POLY_ADDRESS,
            'POLY-API-KEY': headers.POLY_API_KEY,
          }),
        }),
      );
    });

    it('returns null when CLOB returns 404 for an order', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
      });

      await expect(
        fetchClobOrderStatus({ orderId: 'order-404', headers }),
      ).resolves.toBeNull();
    });

    it('throws when CLOB returns a non-404 error status', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      await expect(
        fetchClobOrderStatus({ orderId: 'order-500', headers }),
      ).rejects.toThrow('Failed to fetch CLOB order status (HTTP 500)');
    });
  });
});
