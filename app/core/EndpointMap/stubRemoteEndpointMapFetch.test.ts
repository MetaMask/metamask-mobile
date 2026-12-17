import bundledChinaMap from './bundledChinaMap.json';
import {
  createStubRemoteEndpointMapResponse,
  isEndpointMapConfigUrl,
  STUB_REMOTE_ENDPOINT_MAP_ETAG,
  wrapProbeFetchWithRemoteStub,
} from './stubRemoteEndpointMapFetch';

describe('stubRemoteEndpointMapFetch', () => {
  describe('isEndpointMapConfigUrl', () => {
    it('matches Client Config API and China bootstrap endpoint-map URLs', () => {
      expect(
        isEndpointMapConfigUrl(
          'https://client-config.api.cx.metamask.io/v1/config/endpoint-map/china',
        ),
      ).toBe(true);
      expect(
        isEndpointMapConfigUrl(
          'https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china',
        ),
      ).toBe(true);
    });

    it('ignores probe and unrelated CX URLs', () => {
      expect(
        isEndpointMapConfigUrl(
          'https://client-config.api.cx.metamask.io/v1/flags?client=mobile',
        ),
      ).toBe(false);
      expect(
        isEndpointMapConfigUrl(
          'https://price.api.cx.metamask.io/v3/spot-prices',
        ),
      ).toBe(false);
    });
  });

  describe('createStubRemoteEndpointMapResponse', () => {
    it('returns 200 JSON matching the bundled China map and a stub ETag', async () => {
      const response = createStubRemoteEndpointMapResponse();

      expect(response.status).toBe(200);
      expect(response.headers?.get('etag')).toBe(STUB_REMOTE_ENDPOINT_MAP_ETAG);
      expect(response.headers?.get('ETag')).toBe(STUB_REMOTE_ENDPOINT_MAP_ETAG);
      await expect(response.json()).resolves.toEqual(bundledChinaMap);
    });
  });

  describe('wrapProbeFetchWithRemoteStub', () => {
    it('returns the bundled stub for endpoint-map URLs when enabled', async () => {
      const fetchFn = jest.fn();
      const wrapped = wrapProbeFetchWithRemoteStub(fetchFn, () => true);

      const response = await wrapped(
        'https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china',
        { signal: new AbortController().signal, headers: {} },
      );

      expect(fetchFn).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(bundledChinaMap);
    });

    it('forwards other URLs and is a no-op when disabled', async () => {
      const passthrough = {
        status: 204,
        json: async () => ({}),
      };
      const fetchFn = jest.fn().mockResolvedValue(passthrough);
      const init = {
        signal: new AbortController().signal,
        headers: { accept: 'application/json' },
      };

      const enabled = wrapProbeFetchWithRemoteStub(fetchFn, () => true);
      await expect(
        enabled(
          'https://client-config.api.cx.metamask.io/v1/flags?client=mobile',
          init,
        ),
      ).resolves.toBe(passthrough);
      expect(fetchFn).toHaveBeenCalledWith(
        'https://client-config.api.cx.metamask.io/v1/flags?client=mobile',
        init,
      );

      fetchFn.mockClear();
      const disabled = wrapProbeFetchWithRemoteStub(fetchFn, () => false);
      await expect(
        disabled(
          'https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china',
          init,
        ),
      ).resolves.toBe(passthrough);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });
  });
});
