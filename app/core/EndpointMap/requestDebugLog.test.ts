import type { EndpointMapService } from '@metamask/config-registry-controller/endpoint-map';
import Logger from '../../util/Logger';
import {
  isEndpointMapRequestLogEnabled,
  logEndpointMapRequest,
  wrapSendWithEndpointMapRequestLog,
} from './requestDebugLog';

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));

const mockLog = jest.mocked(Logger.log);

function makeService(
  overrides: Partial<{
    isMappedUrl: boolean;
    mapId: 'default' | 'china';
    classification: 'clean' | 'forged' | 'inconclusive' | undefined;
  }> = {},
): EndpointMapService {
  return {
    isMappedUrl: jest.fn(() => overrides.isMappedUrl ?? true),
    getActiveMapId: jest.fn(() => overrides.mapId ?? 'china'),
    getClassification: jest.fn(() => overrides.classification ?? 'forged'),
  } as unknown as EndpointMapService;
}

describe('requestDebugLog', () => {
  const originalFlag = process.env.MM_ENDPOINT_MAP_REQUEST_LOG;

  afterEach(() => {
    mockLog.mockClear();
    if (originalFlag === undefined) {
      delete process.env.MM_ENDPOINT_MAP_REQUEST_LOG;
    } else {
      process.env.MM_ENDPOINT_MAP_REQUEST_LOG = originalFlag;
    }
  });

  describe('isEndpointMapRequestLogEnabled', () => {
    it('reflects the Babel-inlined build-time flag', () => {
      // Jest inlines process.env.MM_ENDPOINT_MAP_REQUEST_LOG at transform time,
      // so runtime assignment cannot flip this helper. Logging behavior is
      // covered via wrapSendWithEndpointMapRequestLog({ enabled }).
      expect(isEndpointMapRequestLogEnabled()).toBe(false);
    });
  });

  describe('logEndpointMapRequest', () => {
    it('writes the structured entry through Logger.log', () => {
      logEndpointMapRequest({
        timestamp: '2026-12-15T08:00:00.000Z',
        durationMs: 12,
        classification: 'forged',
        mapId: 'china',
        originalUrl: 'https://price.api.cx.metamask.io/v3/spot-prices',
        requestUrl: 'https://price-cx.cirrusway.com/v3/spot-prices',
        status: 200,
      });

      expect(mockLog).toHaveBeenCalledWith('[EndpointMapRequest]', {
        timestamp: '2026-12-15T08:00:00.000Z',
        durationMs: 12,
        classification: 'forged',
        mapId: 'china',
        originalUrl: 'https://price.api.cx.metamask.io/v3/spot-prices',
        requestUrl: 'https://price-cx.cirrusway.com/v3/spot-prices',
        status: 200,
      });
    });
  });

  describe('wrapSendWithEndpointMapRequestLog', () => {
    it('returns the original send when logging is disabled', async () => {
      const send = jest.fn(async () => new Response(null, { status: 200 }));
      const service = makeService();

      const wrapped = wrapSendWithEndpointMapRequestLog(service, send, {
        enabled: false,
      });

      expect(wrapped).toBe(send);
      await wrapped(
        'https://price-cx.cirrusway.com/v3/spot-prices',
        undefined,
        'https://price.api.cx.metamask.io/v3/spot-prices',
      );
      expect(mockLog).not.toHaveBeenCalled();
    });

    it('logs mapped requests with map, URLs, and status when enabled', async () => {
      const send = jest.fn(async () => new Response(null, { status: 200 }));
      const service = makeService({
        isMappedUrl: true,
        mapId: 'china',
        classification: 'forged',
      });

      const wrapped = wrapSendWithEndpointMapRequestLog(service, send, {
        enabled: true,
      });
      await wrapped(
        'https://price-cx.cirrusway.com/v3/spot-prices',
        undefined,
        'https://price.api.cx.metamask.io/v3/spot-prices',
      );

      expect(mockLog).toHaveBeenCalledTimes(1);
      expect(mockLog.mock.calls[0][0]).toBe('[EndpointMapRequest]');
      expect(mockLog.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          classification: 'forged',
          mapId: 'china',
          originalUrl: 'https://price.api.cx.metamask.io/v3/spot-prices',
          requestUrl: 'https://price-cx.cirrusway.com/v3/spot-prices',
          status: 200,
        }),
      );
      expect(typeof mockLog.mock.calls[0][1].timestamp).toBe('string');
      expect(typeof mockLog.mock.calls[0][1].durationMs).toBe('number');
    });

    it('does not log unmapped hosts when enabled', async () => {
      const send = jest.fn(async () => new Response(null, { status: 204 }));
      const service = makeService({ isMappedUrl: false });

      const wrapped = wrapSendWithEndpointMapRequestLog(service, send, {
        enabled: true,
      });
      await wrapped(
        'https://example.com/api',
        undefined,
        'https://example.com/api',
      );

      expect(send).toHaveBeenCalled();
      expect(mockLog).not.toHaveBeenCalled();
    });

    it('logs network_error and rethrows when the transport fails', async () => {
      const send = jest.fn(async () => {
        throw new Error('net::ERR_CONNECTION_RESET');
      });
      const service = makeService({
        mapId: 'default',
        classification: 'clean',
      });

      const wrapped = wrapSendWithEndpointMapRequestLog(service, send, {
        enabled: true,
      });

      await expect(
        wrapped(
          'https://price.api.cx.metamask.io/v3/spot-prices',
          undefined,
          'https://price.api.cx.metamask.io/v3/spot-prices',
        ),
      ).rejects.toThrow('net::ERR_CONNECTION_RESET');

      expect(mockLog).toHaveBeenCalledWith(
        '[EndpointMapRequest]',
        expect.objectContaining({
          mapId: 'default',
          classification: 'clean',
          status: 'network_error',
          error: 'net::ERR_CONNECTION_RESET',
        }),
      );
    });
  });
});
