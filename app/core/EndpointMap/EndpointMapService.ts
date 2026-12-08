import {
  CHOICE_TTL_MS,
  DEBOUNCE_MS,
  DNS_LOOKUP_TIMEOUT_MS,
  DNS_PROBE_HOSTNAMES,
  FAILURE_COOLDOWN_MS,
  FAILURE_THRESHOLD,
  FAILURE_WINDOW_MS,
  GATE_TIMEOUT_MS,
  PROBE_TIMEOUT_MS,
  type EndpointMapConfig,
} from './config';
import { classifyDnsAnswers, combineClassifications } from './ipClassifier';
import { isRewritableUrl, rewriteUrl } from './rewriteUrl';
import type {
  DecisionReason,
  DnsAnswers,
  DnsClassification,
  EndpointMapDefinition,
  EndpointMapId,
  EndpointMapStatus,
  PersistedEndpointMapChoice,
} from './types';

/** Minimal response surface the probe needs. */
export interface ProbeResponse {
  status: number;
  json: () => Promise<unknown>;
  headers?: { get: (name: string) => string | null };
}

export interface TriggerHandlers {
  /** The network transport changed or connectivity came back. */
  onNetworkChange: () => void;
  /** The app returned to the foreground. */
  onForeground: () => void;
}

export interface EndpointMapServiceDeps {
  config: EndpointMapConfig;
  resolveHost: (hostname: string, timeoutMs: number) => Promise<DnsAnswers>;
  /** Raw fetch that bypasses the endpoint-map gate. Used only for probes. */
  probeFetch: (
    url: string,
    init: { signal: AbortSignal; headers: Record<string, string> },
  ) => Promise<ProbeResponse>;
  storage: {
    read: () => string | null;
    write: (value: string) => void;
  };
  /** Subscribes to network and foreground triggers. Returns an unsubscribe. */
  subscribe: (handlers: TriggerHandlers) => () => void;
  /** False when the device is known to be offline. */
  isOnline: () => boolean;
  now?: () => number;
  onError?: (error: Error, context: string) => void;
}

type MapChangeListener = (
  next: EndpointMapId,
  previous: EndpointMapId,
  reason: DecisionReason,
) => void;

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function areMapsEqual(
  a: EndpointMapDefinition,
  b: EndpointMapDefinition,
): boolean {
  return JSON.stringify(a.rules) === JSON.stringify(b.rules);
}

function parsePersisted(
  raw: string | null,
): PersistedEndpointMapChoice | undefined {
  if (!raw) {
    return undefined;
  }
  try {
    const value = JSON.parse(raw) as Partial<PersistedEndpointMapChoice>;
    if (
      (value.mapId === 'default' || value.mapId === 'china') &&
      typeof value.decidedAt === 'number' &&
      (value.classification === 'clean' ||
        value.classification === 'forged' ||
        value.classification === 'inconclusive')
    ) {
      return value as PersistedEndpointMapChoice;
    }
  } catch {
    // Corrupt value: ignore and decide again.
  }
  return undefined;
}

/**
 * Picks the endpoint map (default or China) for the whole app.
 *
 * - DNS is looked up for one or two CX names. Forged answers select the China
 * map without ever connecting to the forged addresses. Clean answers select
 * the default map.
 * - The choice is confirmed with a real 200 from a known-good URL. If the
 * default map fails the probe, the China map is tried. Forged DNS never
 * falls back to the default map, because that would connect to forged IPs.
 * - Triggers: launch, a network transport change, return to foreground, and
 * repeated network failures on a default-map host.
 *
 * Requests to mapped hosts wait (bounded) for an in-flight decision through
 * `waitUntilReady`, then use `rewrite`.
 */
export class EndpointMapService {
  readonly #deps: EndpointMapServiceDeps;

  #config: EndpointMapConfig;

  /** `start()` was called; a disabled service starts once a config enables it. */
  #startRequested = false;

  #activeMapId: EndpointMapId = 'default';

  #status: EndpointMapStatus = 'unknown';

  #epoch = 0;

  #classification: DnsClassification | undefined;

  #persisted: PersistedEndpointMapChoice | undefined;

  #started = false;

  #unsubscribe: (() => void) | undefined;

  #debounceTimer: ReturnType<typeof setTimeout> | undefined;

  readonly #listeners = new Set<MapChangeListener>();

  // Gate: closed while a non-optimistic decision runs.
  #gateOpen = true;

  #gatePromise: Promise<void> = Promise.resolve();

  #resolveGate: () => void = () => undefined;

  #failureTimes: number[] = [];

  #lastFailureProbeAt = Number.NEGATIVE_INFINITY;

  #failureProbeInFlight = false;

  constructor(deps: EndpointMapServiceDeps) {
    this.#deps = deps;
    this.#config = deps.config;
  }

  /** False when the feature is switched off (kill switch or no China hosts). */
  isEnabled(): boolean {
    return this.#config.enabled;
  }

  getActiveMapId(): EndpointMapId {
    return this.#activeMapId;
  }

  getStatus(): EndpointMapStatus {
    return this.#status;
  }

  getConfig(): EndpointMapConfig {
    return this.#config;
  }

  /**
   * DNS classification of the CX probe names. Uses the last decision's result
   * and otherwise looks it up (also when the feature is off), so callers can
   * avoid connecting to forged addresses.
   */
  async getDnsClassification(): Promise<DnsClassification> {
    return this.#classification ?? this.#lookupClassification();
  }

  /**
   * Swaps in a new config (for example a newer endpoint map from the
   * registry). Turning the feature off moves the app to the default map;
   * turning it on starts detection if `start()` was already called. A changed
   * China map while it is active notifies listeners so they can refresh.
   */
  updateConfig(next: EndpointMapConfig): void {
    const previous = this.#config;
    const wasEnabled = previous.enabled;
    this.#config = next;

    if (!next.enabled) {
      if (wasEnabled) {
        this.stop();
        this.#status = 'unknown';
        this.#setActive('default', 'config-update');
      }
      return;
    }

    if (!wasEnabled) {
      if (this.#startRequested) {
        this.start();
      }
      return;
    }

    if (
      this.#activeMapId === 'china' &&
      !areMapsEqual(previous.maps.china, next.maps.china)
    ) {
      this.#notify('china', 'china', 'config-update');
    }
  }

  getActiveMap(): EndpointMapDefinition {
    return this.#config.maps[this.#activeMapId];
  }

  /** Rewrites `url` for the active map. Pass-through when disabled. */
  rewrite(url: string): string {
    if (!this.isEnabled()) {
      return url;
    }
    return rewriteUrl(url, this.getActiveMap());
  }

  /**
   * True when `url` points to a host the China map replaces. Only these
   * requests are gated, rewritten and counted for failure detection.
   */
  isMappedUrl(url: string): boolean {
    return this.isEnabled() && isRewritableUrl(url, this.#config.maps.china);
  }

  /** Subscribe to map changes. Returns an unsubscribe. */
  onMapChange(listener: MapChangeListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /**
   * Resolves when no non-optimistic decision is running, or after `capMs`.
   * The cap guarantees a request is never held back indefinitely.
   */
  async waitUntilReady(capMs: number = GATE_TIMEOUT_MS): Promise<void> {
    if (this.#gateOpen) {
      return;
    }
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, capMs);
      void this.#gatePromise.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /** Loads the persisted choice, subscribes to triggers and decides once. */
  start(): void {
    this.#startRequested = true;
    if (this.#started || !this.isEnabled()) {
      return;
    }
    this.#started = true;

    const { forcedMapId } = this.#config;
    if (forcedMapId) {
      this.#activeMapId = forcedMapId;
      this.#status = 'decided';
      return;
    }

    this.#persisted = parsePersisted(this.#readStorage());
    const optimistic = this.#persisted !== undefined;
    if (this.#persisted) {
      this.#activeMapId = this.#persisted.mapId;
      this.#status = 'decided';
    }

    this.#unsubscribe = this.#deps.subscribe({
      onNetworkChange: () => this.#schedule('network-change'),
      onForeground: () => this.#schedule('foreground'),
    });

    // Decide right away: the debounce only coalesces later bursts.
    this.#decide('launch', optimistic).catch(this.#handleUnexpected('decide'));
  }

  stop(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    if (this.#debounceTimer) {
      clearTimeout(this.#debounceTimer);
      this.#debounceTimer = undefined;
    }
    this.#epoch += 1;
    this.#started = false;
    this.#releaseGate();
  }

  /**
   * Reports a network-level failure (not an HTTP status) for a request that
   * was sent to `url`. After repeated failures on the default map the China
   * map is tried, but only if the default health probe also fails, so a
   * single failing service cannot move the whole app.
   */
  reportFailure(url: string, error: unknown): void {
    const { forcedMapId } = this.#config;
    if (
      !this.isEnabled() ||
      forcedMapId ||
      this.#activeMapId !== 'default' ||
      this.#status === 'probing' ||
      this.#failureProbeInFlight ||
      isAbortError(error) ||
      !this.isMappedUrl(url) ||
      !this.#deps.isOnline()
    ) {
      return;
    }

    const now = this.#now();
    this.#failureTimes = this.#failureTimes.filter(
      (time) => now - time <= FAILURE_WINDOW_MS,
    );
    this.#failureTimes.push(now);

    if (
      this.#failureTimes.length < FAILURE_THRESHOLD ||
      now - this.#lastFailureProbeAt < FAILURE_COOLDOWN_MS
    ) {
      return;
    }

    this.#failureTimes = [];
    this.#lastFailureProbeAt = now;
    this.#failureProbeInFlight = true;
    this.#switchAfterFailures()
      .catch(this.#handleUnexpected('failure-switch'))
      .finally(() => {
        this.#failureProbeInFlight = false;
      });
  }

  #now(): number {
    return (this.#deps.now ?? Date.now)();
  }

  #readStorage(): string | null {
    try {
      return this.#deps.storage.read();
    } catch {
      return null;
    }
  }

  #handleUnexpected(context: string): (error: unknown) => void {
    return (error: unknown) => {
      this.#releaseGate();
      this.#deps.onError?.(
        error instanceof Error ? error : new Error(String(error)),
        context,
      );
    };
  }

  #closeGate(): void {
    if (!this.#gateOpen) {
      return;
    }
    this.#gateOpen = false;
    this.#gatePromise = new Promise<void>((resolve) => {
      this.#resolveGate = resolve;
    });
  }

  #releaseGate(): void {
    if (this.#gateOpen) {
      return;
    }
    this.#gateOpen = true;
    this.#resolveGate();
  }

  /**
   * Coalesces bursts of triggers. A network change closes the gate at once,
   * so no request reaches a default host while DNS may now be forged.
   */
  #schedule(reason: Extract<DecisionReason, 'network-change' | 'foreground'>) {
    const optimistic = reason === 'foreground';
    if (!optimistic) {
      this.#closeGate();
    }
    if (this.#debounceTimer) {
      clearTimeout(this.#debounceTimer);
    }
    this.#debounceTimer = setTimeout(() => {
      this.#debounceTimer = undefined;
      this.#decide(reason, optimistic).catch(this.#handleUnexpected('decide'));
    }, DEBOUNCE_MS);
  }

  async #lookupClassification(): Promise<DnsClassification> {
    const results = await Promise.all(
      DNS_PROBE_HOSTNAMES.map(async (hostname) => {
        try {
          return classifyDnsAnswers(
            await this.#deps.resolveHost(hostname, DNS_LOOKUP_TIMEOUT_MS),
          );
        } catch {
          return 'inconclusive' as const;
        }
      }),
    );
    return combineClassifications(results);
  }

  async #probe(mapId: EndpointMapId): Promise<boolean> {
    const config = this.#config;
    const url = rewriteUrl(config.probeUrl, config.maps[mapId]);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(false);
      }, PROBE_TIMEOUT_MS);
    });

    const request = (async () => {
      try {
        const response = await this.#deps.probeFetch(url, {
          signal: controller.signal,
          headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        });
        // Only a real 200 with a JSON body counts: a captive portal or an
        // error page that answers 200 with HTML must not pass.
        if (response.status !== 200) {
          return false;
        }
        await response.json();
        return true;
      } catch {
        return false;
      }
    })();

    try {
      return await Promise.race([request, timeout]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  #canSkipProbe(
    mapId: EndpointMapId,
    classification: DnsClassification,
  ): boolean {
    const persisted = this.#persisted;
    return (
      persisted !== undefined &&
      classification !== 'inconclusive' &&
      persisted.mapId === mapId &&
      persisted.classification === classification &&
      this.#now() - persisted.decidedAt < CHOICE_TTL_MS
    );
  }

  async #decide(reason: DecisionReason, optimistic: boolean): Promise<void> {
    this.#epoch += 1;
    const epoch = this.#epoch;

    if (!optimistic) {
      this.#status = 'probing';
      this.#closeGate();
    }

    const classification = await this.#lookupClassification();
    if (epoch !== this.#epoch) {
      return;
    }
    this.#classification = classification;

    // Forged DNS only ever tries the China map: probing the default map would
    // connect to the forged addresses.
    const candidates: EndpointMapId[] =
      classification === 'forged' ? ['china'] : ['default', 'china'];

    if (this.#canSkipProbe(candidates[0], classification)) {
      this.#commit(candidates[0], reason, classification);
      return;
    }

    for (const mapId of candidates) {
      // eslint-disable-next-line no-await-in-loop
      const confirmed = await this.#probe(mapId);
      if (epoch !== this.#epoch) {
        return;
      }
      if (confirmed) {
        this.#commit(mapId, reason, classification);
        return;
      }
    }

    // Nothing answered. Forged DNS still belongs on the China map. Otherwise
    // keep the current map and let requests fail with the normal network error.
    const fallback = classification === 'forged' ? 'china' : this.#activeMapId;
    this.#setActive(fallback, reason);
    this.#status = 'failed';
    this.#releaseGate();
  }

  async #switchAfterFailures(): Promise<void> {
    const epoch = this.#epoch;
    // A passing default probe means only one service failed: stay put.
    if (await this.#probe('default')) {
      return;
    }
    if (epoch !== this.#epoch || this.#activeMapId !== 'default') {
      return;
    }
    if (await this.#probe('china')) {
      if (epoch !== this.#epoch || this.#activeMapId !== 'default') {
        return;
      }
      this.#commit(
        'china',
        'request-failure',
        this.#classification ?? 'inconclusive',
      );
    }
  }

  #commit(
    mapId: EndpointMapId,
    reason: DecisionReason,
    classification: DnsClassification,
  ): void {
    this.#setActive(mapId, reason);
    this.#status = 'decided';
    this.#persisted = { mapId, decidedAt: this.#now(), classification };
    try {
      this.#deps.storage.write(JSON.stringify(this.#persisted));
    } catch (error) {
      this.#deps.onError?.(
        error instanceof Error ? error : new Error(String(error)),
        'persist',
      );
    }
    this.#releaseGate();
  }

  #setActive(mapId: EndpointMapId, reason: DecisionReason): void {
    const previous = this.#activeMapId;
    this.#activeMapId = mapId;
    if (previous === mapId) {
      return;
    }
    this.#notify(mapId, previous, reason);
  }

  #notify(
    next: EndpointMapId,
    previous: EndpointMapId,
    reason: DecisionReason,
  ): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(next, previous, reason);
      } catch (error) {
        this.#deps.onError?.(
          error instanceof Error ? error : new Error(String(error)),
          'map-change-listener',
        );
      }
    }
  }
}
