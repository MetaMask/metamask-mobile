import type {
  EndpointMapDefinition,
  EndpointMapService,
} from '@metamask/config-registry-controller/endpoint-map';
import {
  createNativeEndpointMapSync,
  requestNativeEndpointMapSync,
  resetNativeEndpointMapSyncForTesting,
  startNativeEndpointMapSync,
  toNativeHostRules,
} from './nativeSync';

const ALLOWED = ['cirrusway.com'];

const CHINA_MAP: EndpointMapDefinition = {
  id: 'china',
  rules: [
    {
      match: { exact: 'Static.CX.metamask.io' },
      to: { host: 'static-cx.cirrusway.com' },
    },
    {
      match: { suffix: '.api.cx.metamask.io' },
      to: { suffix: '.cx.cirrusway.com' },
    },
    {
      match: { suffix: '.metamask.io' },
      to: { suffix: '-mm.cirrusway.com' },
    },
    {
      match: { exact: 'mainnet.infura.io' },
      to: { host: 'mainnet-rpc.cirrusway.com' },
      pathPrefix: '/v3/',
    },
    {
      match: { exact: 'evil.metamask.io' },
      to: { host: 'evil.example.com' },
    },
  ],
};

const DEFAULT_MAP: EndpointMapDefinition = { id: 'default', rules: [] };

const createNativeModule = () => ({
  setActiveHostMap: jest.fn(),
  clear: jest.fn(),
});

type MapChangeListener = Parameters<EndpointMapService['onMapChange']>[0];

const createService = (map: EndpointMapDefinition, enabled = true) => {
  const listeners: MapChangeListener[] = [];
  const state = { map, enabled };
  return {
    state,
    isEnabled: () => state.enabled,
    getActiveMap: () => state.map,
    onMapChange: (listener: MapChangeListener) => {
      listeners.push(listener);
      return () => undefined;
    },
    emitMapChange: () =>
      listeners.forEach((listener) =>
        listener('china', 'default', 'network-change'),
      ),
  };
};

describe('toNativeHostRules', () => {
  it('keeps valid host-only rules inside the allowlist, lowercased', () => {
    expect(toNativeHostRules(CHINA_MAP, ALLOWED)).toEqual([
      {
        match: 'exact',
        from: 'static.cx.metamask.io',
        to: 'static-cx.cirrusway.com',
      },
      {
        match: 'suffix',
        from: '.api.cx.metamask.io',
        to: '.cx.cirrusway.com',
      },
    ]);
  });

  it('returns no rules for the default map', () => {
    expect(toNativeHostRules(DEFAULT_MAP, ALLOWED)).toEqual([]);
  });
});

describe('createNativeEndpointMapSync', () => {
  it('sends the rules and the trimmed Cirrusway key', () => {
    const nativeModule = createNativeModule();
    const sync = createNativeEndpointMapSync(createService(CHINA_MAP), {
      allowedTargetDomains: ALLOWED,
      cirruswayKey: ' secret ',
      nativeModule,
    });

    sync();

    const payload = JSON.parse(nativeModule.setActiveHostMap.mock.calls[0][0]);
    expect(payload.key).toBe('secret');
    expect(payload.rules).toHaveLength(2);
  });

  it('clears native when the active map has no host rules', () => {
    const nativeModule = createNativeModule();
    const service = createService(CHINA_MAP);
    const sync = createNativeEndpointMapSync(service, {
      allowedTargetDomains: ALLOWED,
      nativeModule,
    });
    sync();

    service.state.map = DEFAULT_MAP;
    sync();

    expect(nativeModule.clear).toHaveBeenCalledTimes(1);
  });

  it('clears native when the service is disabled', () => {
    const nativeModule = createNativeModule();
    const sync = createNativeEndpointMapSync(createService(CHINA_MAP, false), {
      allowedTargetDomains: ALLOWED,
      nativeModule,
    });

    sync();

    expect(nativeModule.clear).toHaveBeenCalledTimes(1);
    expect(nativeModule.setActiveHostMap).not.toHaveBeenCalled();
  });

  it('does not resend an identical payload', () => {
    const nativeModule = createNativeModule();
    const sync = createNativeEndpointMapSync(createService(CHINA_MAP), {
      allowedTargetDomains: ALLOWED,
      nativeModule,
    });

    sync();
    sync();

    expect(nativeModule.setActiveHostMap).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the native module is missing', () => {
    const service = createService(CHINA_MAP);
    const getActiveMap = jest.spyOn(service, 'getActiveMap');
    const sync = createNativeEndpointMapSync(service, {
      allowedTargetDomains: ALLOWED,
    });

    expect(() => sync()).not.toThrow();
    expect(getActiveMap).not.toHaveBeenCalled();
  });
});

describe('startNativeEndpointMapSync', () => {
  afterEach(() => {
    resetNativeEndpointMapSyncForTesting();
  });

  it('syncs at once and again on every map switch', () => {
    const nativeModule = createNativeModule();
    const service = createService(DEFAULT_MAP);

    startNativeEndpointMapSync(service, {
      allowedTargetDomains: ALLOWED,
      nativeModule,
    });
    expect(nativeModule.clear).toHaveBeenCalledTimes(1);

    service.state.map = CHINA_MAP;
    service.emitMapChange();

    expect(nativeModule.setActiveHostMap).toHaveBeenCalledTimes(1);
  });

  it('resyncs on request after a remote refresh changes the rules', async () => {
    const nativeModule = createNativeModule();
    const service = createService(CHINA_MAP);
    startNativeEndpointMapSync(service, {
      allowedTargetDomains: ALLOWED,
      nativeModule,
    });

    service.state.map = { ...CHINA_MAP, rules: CHINA_MAP.rules.slice(1) };
    requestNativeEndpointMapSync();
    expect(nativeModule.setActiveHostMap).toHaveBeenCalledTimes(1);
    await Promise.resolve();

    expect(nativeModule.setActiveHostMap).toHaveBeenCalledTimes(2);
    const payload = JSON.parse(nativeModule.setActiveHostMap.mock.calls[1][0]);
    expect(payload.rules).toHaveLength(1);
  });

  it('ignores sync requests before the sync starts', () => {
    expect(() => requestNativeEndpointMapSync()).not.toThrow();
  });
});
