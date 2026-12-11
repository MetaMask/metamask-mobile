import {
  CHOICE_TTL_MS,
  DEBOUNCE_MS,
  FAILURE_COOLDOWN_MS,
  GATE_TIMEOUT_MS,
  PROBE_TIMEOUT_MS,
  buildEndpointMapConfig,
} from './config';
import {
  EndpointMapService,
  type EndpointMapServiceDeps,
  type ProbeResponse,
  type TriggerHandlers,
} from './EndpointMapService';
import type { DnsAnswers, PersistedEndpointMapChoice } from './types';

const CLEAN: DnsAnswers = { a: ['104.18.32.47'], aaaa: [] };
const FORGED: DnsAnswers = { a: ['104.18.32.47'], aaaa: ['2001::'] };
const EMPTY: DnsAnswers = { a: [], aaaa: [] };

const CHINA_ENV = {
  edgeOneCxSuffix: '.cx.edge.example.com',
  edgeOneMainnetHost: 'mainnet-rpc.edge.example.com',
  probeUrl: 'https://client-config.api.cx.metamask.io/v1/health',
};
const DEFAULT_PROBE = 'https://client-config.api.cx.metamask.io/v1/health';
const CHINA_PROBE = 'https://client-config.api.cx.edge.example.com/v1/health';
const CX_URL = 'https://price.api.cx.metamask.io/v3/spot-prices';

interface Harness {
  service: EndpointMapService;
  handlers: () => TriggerHandlers;
  resolveHost: jest.Mock;
  probeFetch: jest.Mock;
  stored: { value: string | null };
  online: { value: boolean };
  nowRef: { value: number };
  unsubscribe: jest.Mock;
  errors: [Error, string][];
}

function ok(): ProbeResponse {
  return { status: 200, json: async () => ({}) };
}

/** Probe results keyed by URL; unknown URLs fail like a network error. */
function createProbe(results: Record<string, 'ok' | 'fail' | 'hang' | number>) {
  return jest.fn(async (url: string, init: { signal: AbortSignal }) => {
    const result = results[url] ?? 'fail';
    if (result === 'ok') {
      return ok();
    }
    if (typeof result === 'number') {
      return { status: result, json: async () => ({}) };
    }
    if (result === 'hang') {
      return new Promise<ProbeResponse>((_resolve, reject) => {
        init.signal.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
        );
      });
    }
    throw new Error('Network request failed');
  });
}

function setup(
  options: {
    dns?: DnsAnswers | Error;
    probes?: Record<string, 'ok' | 'fail' | 'hang' | number>;
    persisted?: PersistedEndpointMapChoice;
    env?: Parameters<typeof buildEndpointMapConfig>[0];
  } = {},
): Harness {
  const stored = {
    value: options.persisted ? JSON.stringify(options.persisted) : null,
  };
  const online = { value: true };
  const nowRef = { value: 1_000_000 };
  const errors: [Error, string][] = [];
  const unsubscribe = jest.fn();
  let captured: TriggerHandlers | undefined;

  const resolveHost = jest.fn(async () => {
    const dns = options.dns ?? CLEAN;
    if (dns instanceof Error) {
      throw dns;
    }
    return dns;
  });
  const probeFetch = createProbe(
    options.probes ?? { [DEFAULT_PROBE]: 'ok', [CHINA_PROBE]: 'ok' },
  );

  const deps: EndpointMapServiceDeps = {
    config: buildEndpointMapConfig(options.env ?? CHINA_ENV),
    resolveHost,
    probeFetch,
    storage: {
      read: () => stored.value,
      write: (value) => {
        stored.value = value;
      },
    },
    subscribe: (handlers) => {
      captured = handlers;
      return unsubscribe;
    },
    isOnline: () => online.value,
    now: () => nowRef.value,
    onError: (error, context) => errors.push([error, context]),
  };

  return {
    service: new EndpointMapService(deps),
    handlers: () => {
      if (!captured) {
        throw new Error('service not started');
      }
      return captured;
    },
    resolveHost,
    probeFetch,
    stored,
    online,
    nowRef,
    unsubscribe,
    errors,
  };
}

/** Lets pending promise callbacks run without advancing fake timers. */
async function flush(times = 20): Promise<void> {
  for (let index = 0; index < times; index++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

describe('EndpointMapService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('when the feature is off', () => {
    it('stays on the default map and never touches the network', async () => {
      const harness = setup({ env: {} });

      harness.service.start();
      await flush();

      expect(harness.service.isEnabled()).toBe(false);
      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.resolveHost).not.toHaveBeenCalled();
      expect(harness.probeFetch).not.toHaveBeenCalled();
      expect(harness.service.rewrite(CX_URL)).toBe(CX_URL);
      expect(harness.service.isMappedUrl(CX_URL)).toBe(false);
    });

    it('stays off with the kill switch even when China hosts are set', async () => {
      const harness = setup({ env: { ...CHINA_ENV, disabled: 'true' } });

      harness.service.start();
      await flush();

      expect(harness.resolveHost).not.toHaveBeenCalled();
    });
  });

  describe('forced map', () => {
    it('uses the forced map without detection', async () => {
      const harness = setup({ env: { ...CHINA_ENV, force: 'china' } });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.getStatus()).toBe('decided');
      expect(harness.resolveHost).not.toHaveBeenCalled();
      expect(harness.service.rewrite(CX_URL)).toBe(
        'https://price.api.cx.edge.example.com/v3/spot-prices',
      );
    });
  });

  describe('launch without a persisted choice', () => {
    it('closes the gate synchronously so no request can slip through', () => {
      const harness = setup();

      harness.service.start();

      expect(harness.service.getStatus()).toBe('probing');
    });

    it('selects the default map for clean DNS after a 200 probe', async () => {
      const harness = setup({ dns: CLEAN });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.service.getStatus()).toBe('decided');
      expect(harness.probeFetch).toHaveBeenCalledTimes(1);
      expect(harness.probeFetch.mock.calls[0][0]).toBe(DEFAULT_PROBE);
    });

    it('selects the China map for forged DNS and never probes the default map', async () => {
      const harness = setup({ dns: FORGED });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.getStatus()).toBe('decided');
      const probed = harness.probeFetch.mock.calls.map(([url]) => url);
      expect(probed).toEqual([CHINA_PROBE]);
    });

    it('falls back to the China map when the default probe fails on clean DNS', async () => {
      const harness = setup({
        dns: CLEAN,
        probes: { [DEFAULT_PROBE]: 'fail', [CHINA_PROBE]: 'ok' },
      });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.getStatus()).toBe('decided');
    });

    it('treats a non-200 answer as a failed probe', async () => {
      const harness = setup({
        dns: CLEAN,
        probes: { [DEFAULT_PROBE]: 403, [CHINA_PROBE]: 'ok' },
      });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('treats a 200 with an unparseable body as a failed probe', async () => {
      const harness = setup({ dns: CLEAN });
      harness.probeFetch.mockImplementation(async (url: string) =>
        url === DEFAULT_PROBE
          ? {
              status: 200,
              json: async () => {
                throw new SyntaxError('Unexpected token <');
              },
            }
          : ok(),
      );

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('fails quickly when the default probe hangs, then tries the other map', async () => {
      const harness = setup({
        dns: CLEAN,
        probes: { [DEFAULT_PROBE]: 'hang', [CHINA_PROBE]: 'ok' },
      });

      harness.service.start();
      await flush();
      expect(harness.service.getActiveMapId()).toBe('default');

      jest.advanceTimersByTime(PROBE_TIMEOUT_MS);
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.getStatus()).toBe('decided');
    });

    it('tries the default map first when DNS lookups all fail', async () => {
      const harness = setup({ dns: new Error('lookup failed') });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.probeFetch.mock.calls[0][0]).toBe(DEFAULT_PROBE);
    });

    it('tries the default map first when DNS answers are empty', async () => {
      const harness = setup({ dns: EMPTY });

      harness.service.start();
      await flush();

      expect(harness.probeFetch.mock.calls[0][0]).toBe(DEFAULT_PROBE);
    });

    it('ends as failed and keeps the default map when both maps fail on clean DNS', async () => {
      const harness = setup({ dns: CLEAN, probes: {} });

      harness.service.start();
      await flush();

      expect(harness.service.getStatus()).toBe('failed');
      expect(harness.service.getActiveMapId()).toBe('default');
    });

    it('stays on the China map when forged DNS and the China probe fails', async () => {
      const harness = setup({ dns: FORGED, probes: {} });

      harness.service.start();
      await flush();

      expect(harness.service.getStatus()).toBe('failed');
      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.probeFetch).toHaveBeenCalledTimes(1);
    });

    it('persists the confirmed choice', async () => {
      const harness = setup({ dns: FORGED });

      harness.service.start();
      await flush();

      expect(JSON.parse(harness.stored.value as string)).toEqual({
        mapId: 'china',
        decidedAt: harness.nowRef.value,
        classification: 'forged',
      });
    });

    it('does not persist a failed decision', async () => {
      const harness = setup({ dns: CLEAN, probes: {} });

      harness.service.start();
      await flush();

      expect(harness.stored.value).toBeNull();
    });

    it('requires only one of the two DNS names to be clean', async () => {
      const harness = setup();
      harness.resolveHost
        .mockResolvedValueOnce(CLEAN)
        .mockRejectedValueOnce(new Error('timeout'));

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
    });

    it('treats one forged name as forged', async () => {
      const harness = setup();
      harness.resolveHost
        .mockResolvedValueOnce(CLEAN)
        .mockResolvedValueOnce(FORGED);

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });
  });

  describe('launch with a persisted choice', () => {
    const persistedChina: PersistedEndpointMapChoice = {
      mapId: 'china',
      decidedAt: 1_000_000 - 1000,
      classification: 'forged',
    };

    it('uses the persisted map immediately and does not gate requests', () => {
      const harness = setup({ persisted: persistedChina, dns: FORGED });

      harness.service.start();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.getStatus()).toBe('decided');
    });

    it('skips the HTTP probe when DNS is unchanged and the choice is recent', async () => {
      const harness = setup({ persisted: persistedChina, dns: FORGED });

      harness.service.start();
      await flush();

      expect(harness.resolveHost).toHaveBeenCalled();
      expect(harness.probeFetch).not.toHaveBeenCalled();
      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('probes again when the persisted choice is older than the TTL', async () => {
      const harness = setup({
        persisted: {
          ...persistedChina,
          decidedAt: 1_000_000 - CHOICE_TTL_MS - 1,
        },
        dns: FORGED,
      });

      harness.service.start();
      await flush();

      expect(harness.probeFetch).toHaveBeenCalledTimes(1);
    });

    it('moves from a persisted China choice to default when DNS is now clean', async () => {
      const harness = setup({ persisted: persistedChina, dns: CLEAN });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.probeFetch.mock.calls[0][0]).toBe(DEFAULT_PROBE);
    });

    it('moves from a persisted default choice to China when DNS is now forged', async () => {
      const harness = setup({
        persisted: {
          mapId: 'default',
          decidedAt: 1_000_000 - 1000,
          classification: 'clean',
        },
        dns: FORGED,
      });

      harness.service.start();
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('ignores a corrupt persisted value', async () => {
      const harness = setup();
      harness.stored.value = '{not json';

      harness.service.start();

      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.service.getStatus()).toBe('probing');
    });
  });

  describe('network changes', () => {
    async function startDecided(harness: Harness) {
      harness.service.start();
      await flush();
    }

    it('closes the gate at once, then decides after the debounce', async () => {
      const harness = setup({ dns: CLEAN });
      await startDecided(harness);
      harness.resolveHost.mockClear();
      harness.probeFetch.mockClear();

      harness.handlers().onNetworkChange();

      expect(harness.service.getStatus()).toBe('decided');
      const ready = jest.fn();
      void harness.service.waitUntilReady().then(ready);
      await flush();
      expect(ready).not.toHaveBeenCalled();

      harness.resolveHost.mockResolvedValue(FORGED);
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      expect(ready).toHaveBeenCalled();
      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('coalesces a burst of changes into one lookup round', async () => {
      const harness = setup({ dns: CLEAN });
      await startDecided(harness);
      harness.resolveHost.mockClear();

      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS - 50);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS - 50);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      // Two DNS names, looked up once.
      expect(harness.resolveHost).toHaveBeenCalledTimes(2);
    });

    it('moves to the China map when a VPN turn-off leaves forged DNS', async () => {
      const harness = setup({ dns: CLEAN });
      await startDecided(harness);

      harness.resolveHost.mockResolvedValue(FORGED);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('moves back to the default map when DNS turns clean', async () => {
      const harness = setup({ dns: FORGED });
      await startDecided(harness);
      expect(harness.service.getActiveMapId()).toBe('china');

      harness.resolveHost.mockResolvedValue(CLEAN);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
    });

    it('drops a stale result when a newer decision supersedes it', async () => {
      const harness = setup({ dns: CLEAN });
      await startDecided(harness);

      let releaseFirst: (answers: DnsAnswers) => void = () => undefined;
      harness.resolveHost.mockImplementationOnce(
        async () =>
          new Promise<DnsAnswers>((resolve) => {
            releaseFirst = resolve;
          }),
      );
      harness.resolveHost.mockResolvedValue(CLEAN);

      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      harness.resolveHost.mockResolvedValue(FORGED);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();
      expect(harness.service.getActiveMapId()).toBe('china');

      releaseFirst(CLEAN);
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
    });

    it('notifies listeners once per map change', async () => {
      const harness = setup({ dns: CLEAN });
      const listener = jest.fn();
      harness.service.onMapChange(listener);
      await startDecided(harness);
      expect(listener).not.toHaveBeenCalled();

      harness.resolveHost.mockResolvedValue(FORGED);
      harness.handlers().onNetworkChange();
      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        'china',
        'default',
        'network-change',
      );
    });

    it('keeps the other listeners running when one throws', async () => {
      const harness = setup({ dns: FORGED });
      const bad = jest.fn(() => {
        throw new Error('listener failed');
      });
      const good = jest.fn();
      harness.service.onMapChange(bad);
      harness.service.onMapChange(good);

      await startDecided(harness);

      expect(good).toHaveBeenCalledTimes(1);
      expect(harness.errors[0][1]).toBe('map-change-listener');
    });

    it('stops notifying an unsubscribed listener', async () => {
      const harness = setup({ dns: FORGED });
      const listener = jest.fn();
      harness.service.onMapChange(listener)();

      await startDecided(harness);

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('foreground', () => {
    it('re-checks without closing the gate', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();

      harness.resolveHost.mockResolvedValue(FORGED);
      harness.handlers().onForeground();

      const ready = jest.fn();
      void harness.service.waitUntilReady().then(ready);
      await flush();
      expect(ready).toHaveBeenCalled();

      jest.advanceTimersByTime(DEBOUNCE_MS);
      await flush();
      expect(harness.service.getActiveMapId()).toBe('china');
    });
  });

  describe('waitUntilReady', () => {
    it('resolves immediately when no decision is running', async () => {
      const harness = setup({ persisted: undefined, dns: CLEAN });

      await expect(harness.service.waitUntilReady()).resolves.toBeUndefined();
    });

    it('resolves when the decision completes', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      const ready = jest.fn();
      void harness.service.waitUntilReady().then(ready);

      await flush();

      expect(ready).toHaveBeenCalled();
    });

    it('resolves after the cap even if the decision never finishes', async () => {
      const harness = setup({ dns: CLEAN });
      harness.resolveHost.mockImplementation(
        async () => new Promise(() => undefined),
      );
      harness.service.start();
      const ready = jest.fn();
      void harness.service.waitUntilReady(GATE_TIMEOUT_MS).then(ready);

      await flush();
      expect(ready).not.toHaveBeenCalled();
      jest.advanceTimersByTime(GATE_TIMEOUT_MS);
      await flush();

      expect(ready).toHaveBeenCalled();
    });

    it('releases the gate when a decision throws unexpectedly', async () => {
      const harness = setup({ dns: CLEAN });
      harness.probeFetch.mockImplementation(() => {
        throw new Error('sync boom');
      });
      harness.service.start();
      const ready = jest.fn();
      void harness.service.waitUntilReady().then(ready);

      await flush();

      expect(ready).toHaveBeenCalled();
    });
  });

  describe('request-failure trigger', () => {
    async function startOnDefault(harness: Harness) {
      harness.service.start();
      await flush();
      harness.probeFetch.mockClear();
    }

    it('ignores a single failure', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('switches to China after repeated failures when default is down and China is up', async () => {
      const harness = setup({
        dns: CLEAN,
        probes: { [DEFAULT_PROBE]: 'ok', [CHINA_PROBE]: 'ok' },
      });
      await startOnDefault(harness);
      harness.probeFetch.mockImplementation(async (url: string) =>
        url === CHINA_PROBE ? ok() : Promise.reject(new Error('down')),
      );

      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      await flush();

      expect(harness.service.getActiveMapId()).toBe('china');
      expect(
        (JSON.parse(harness.stored.value as string) as { mapId: string }).mapId,
      ).toBe('china');
    });

    it('stays on default when the default health probe still passes', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
      const probed = harness.probeFetch.mock.calls.map(([url]) => url);
      expect(probed).toEqual([DEFAULT_PROBE]);
    });

    it('stays on default when the China probe also fails', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);
      harness.probeFetch.mockRejectedValue(new Error('down'));

      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      harness.service.reportFailure(CX_URL, new Error('net::ERR_FAILED'));
      await flush();

      expect(harness.service.getActiveMapId()).toBe('default');
    });

    it('does not count failures while offline', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);
      harness.online.value = false;

      harness.service.reportFailure(CX_URL, new Error('offline'));
      harness.service.reportFailure(CX_URL, new Error('offline'));
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('does not count aborted requests', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);
      const abort = Object.assign(new Error('Aborted'), { name: 'AbortError' });

      harness.service.reportFailure(CX_URL, abort);
      harness.service.reportFailure(CX_URL, abort);
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('does not count failures on unmapped hosts', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure('https://example.com/x', new Error('x'));
      harness.service.reportFailure('https://example.com/x', new Error('x'));
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('counts mainnet.infura.io failures', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure(
        'https://mainnet.infura.io/v3/key',
        new Error('x'),
      );
      harness.service.reportFailure(
        'https://mainnet.infura.io/v3/key',
        new Error('x'),
      );
      await flush();

      expect(harness.probeFetch).toHaveBeenCalled();
    });

    it('ignores failures once on the China map', async () => {
      const harness = setup({ dns: FORGED });
      harness.service.start();
      await flush();
      harness.probeFetch.mockClear();

      harness.service.reportFailure(CX_URL, new Error('x'));
      harness.service.reportFailure(CX_URL, new Error('x'));
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('expires failures outside the window', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure(CX_URL, new Error('x'));
      harness.nowRef.value += 60_000;
      harness.service.reportFailure(CX_URL, new Error('x'));
      await flush();

      expect(harness.probeFetch).not.toHaveBeenCalled();
    });

    it('rate-limits probes with a cooldown', async () => {
      const harness = setup({ dns: CLEAN });
      await startOnDefault(harness);

      harness.service.reportFailure(CX_URL, new Error('x'));
      harness.service.reportFailure(CX_URL, new Error('x'));
      await flush();
      const callsAfterFirst = harness.probeFetch.mock.calls.length;

      harness.service.reportFailure(CX_URL, new Error('x'));
      harness.service.reportFailure(CX_URL, new Error('x'));
      await flush();
      expect(harness.probeFetch.mock.calls.length).toBe(callsAfterFirst);

      harness.nowRef.value += FAILURE_COOLDOWN_MS + 1;
      harness.service.reportFailure(CX_URL, new Error('x'));
      harness.service.reportFailure(CX_URL, new Error('x'));
      await flush();
      expect(harness.probeFetch.mock.calls.length).toBeGreaterThan(
        callsAfterFirst,
      );
    });
  });

  describe('rewrite and mapped URLs', () => {
    it('rewrites CX and mainnet hosts on the China map and leaves others', async () => {
      const harness = setup({ dns: FORGED });
      harness.service.start();
      await flush();

      expect(harness.service.rewrite(CX_URL)).toBe(
        'https://price.api.cx.edge.example.com/v3/spot-prices',
      );
      expect(harness.service.rewrite('https://mainnet.infura.io/v3/k')).toBe(
        'https://mainnet-rpc.edge.example.com/v3/k',
      );
      expect(harness.service.rewrite('https://example.com/x')).toBe(
        'https://example.com/x',
      );
    });

    it('treats CX and mainnet hosts as mapped regardless of the active map', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();

      expect(harness.service.isMappedUrl(CX_URL)).toBe(true);
      expect(
        harness.service.isMappedUrl('https://mainnet.infura.io/v3/k'),
      ).toBe(true);
      expect(harness.service.isMappedUrl('https://example.com')).toBe(false);
    });
  });

  describe('stop', () => {
    it('unsubscribes, cancels a pending debounce and releases the gate', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();
      harness.handlers().onNetworkChange();
      harness.resolveHost.mockClear();

      harness.service.stop();
      jest.advanceTimersByTime(DEBOUNCE_MS * 2);
      await flush();

      expect(harness.unsubscribe).toHaveBeenCalled();
      expect(harness.resolveHost).not.toHaveBeenCalled();
      await expect(harness.service.waitUntilReady()).resolves.toBeUndefined();
    });

    it('does nothing on a second start', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();
      harness.resolveHost.mockClear();

      harness.service.start();
      await flush();

      expect(harness.resolveHost).not.toHaveBeenCalled();
    });
  });

  describe('updateConfig', () => {
    const OTHER_CHINA_CONFIG = buildEndpointMapConfig({
      ...CHINA_ENV,
      edgeOneCxSuffix: '.cx.other.example.com',
    });

    it('moves to the default map and stops when a config turns the feature off', async () => {
      const harness = setup({ dns: FORGED });
      const listener = jest.fn();
      harness.service.onMapChange(listener);
      harness.service.start();
      await flush();
      expect(harness.service.getActiveMapId()).toBe('china');

      harness.service.updateConfig(buildEndpointMapConfig({}));

      expect(harness.service.isEnabled()).toBe(false);
      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.service.getStatus()).toBe('unknown');
      expect(listener).toHaveBeenLastCalledWith(
        'default',
        'china',
        'config-update',
      );
      expect(harness.unsubscribe).toHaveBeenCalled();
      expect(harness.service.rewrite(CX_URL)).toBe(CX_URL);
    });

    it('starts detection when a config turns the feature on after start()', async () => {
      const harness = setup({ dns: FORGED, env: {} });
      harness.service.start();
      await flush();
      expect(harness.resolveHost).not.toHaveBeenCalled();

      harness.service.updateConfig(buildEndpointMapConfig(CHINA_ENV));
      await flush();

      expect(harness.resolveHost).toHaveBeenCalled();
      expect(harness.service.getActiveMapId()).toBe('china');
      expect(harness.service.rewrite(CX_URL)).toBe(
        'https://price.api.cx.edge.example.com/v3/spot-prices',
      );
    });

    it('does not start detection when start() was never called', async () => {
      const harness = setup({ dns: FORGED, env: {} });

      harness.service.updateConfig(buildEndpointMapConfig(CHINA_ENV));
      await flush();

      expect(harness.service.isEnabled()).toBe(true);
      expect(harness.resolveHost).not.toHaveBeenCalled();
    });

    it('applies a changed China map at once and notifies listeners', async () => {
      const harness = setup({ dns: FORGED });
      harness.service.start();
      await flush();
      const listener = jest.fn();
      harness.service.onMapChange(listener);

      harness.service.updateConfig(OTHER_CHINA_CONFIG);

      expect(listener).toHaveBeenCalledWith('china', 'china', 'config-update');
      expect(harness.service.rewrite(CX_URL)).toBe(
        'https://price.api.cx.other.example.com/v3/spot-prices',
      );
    });

    it('does not notify when the China map is unchanged', async () => {
      const harness = setup({ dns: FORGED });
      harness.service.start();
      await flush();
      const listener = jest.fn();
      harness.service.onMapChange(listener);

      harness.service.updateConfig(buildEndpointMapConfig(CHINA_ENV));

      expect(listener).not.toHaveBeenCalled();
    });

    it('does not notify while the default map is active', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();
      const listener = jest.fn();
      harness.service.onMapChange(listener);

      harness.service.updateConfig(OTHER_CHINA_CONFIG);

      expect(listener).not.toHaveBeenCalled();
      expect(harness.service.getActiveMapId()).toBe('default');
      expect(harness.service.getConfig()).toBe(OTHER_CHINA_CONFIG);
    });
  });

  describe('getDnsClassification', () => {
    it('looks DNS up when no decision has run, even with the feature off', async () => {
      const harness = setup({ dns: FORGED, env: {} });

      await expect(harness.service.getDnsClassification()).resolves.toBe(
        'forged',
      );
      expect(harness.resolveHost).toHaveBeenCalled();
    });

    it('reuses the last decision without a new lookup', async () => {
      const harness = setup({ dns: CLEAN });
      harness.service.start();
      await flush();
      harness.resolveHost.mockClear();

      await expect(harness.service.getDnsClassification()).resolves.toBe(
        'clean',
      );
      expect(harness.resolveHost).not.toHaveBeenCalled();
    });
  });
});
