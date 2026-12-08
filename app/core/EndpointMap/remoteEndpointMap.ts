import {
  CLIENT_CONFIG_HOST,
  ENDPOINT_MAP_PATH,
  REMOTE_FETCH_TIMEOUT_MS,
  REMOTE_REFRESH_INTERVAL_MS,
  REMOTE_RETRY_INTERVAL_MS,
  buildEndpointMapConfig,
  hasEnvChinaOverride,
  parseBootstrapHosts,
  type EndpointMapConfig,
  type EndpointMapEnv,
} from './config';
import type { ProbeResponse } from './EndpointMapService';
import { validateEndpointMapDocument } from './endpointMapValidation';
import type {
  DnsClassification,
  EndpointMapDocument,
  PersistedRemoteEndpointMap,
} from './types';

export type EndpointMapSource = 'none' | 'snapshot' | 'persisted' | 'remote';

export interface RemoteEndpointMapLoaderDeps {
  env: EndpointMapEnv;
  /** The snapshot bundled in the app (`endpointMapSnapshot.json`). */
  bundledSnapshot: unknown;
  /** `keyId` to raw Ed25519 public key (hex). Non-empty requires signatures. */
  publicKeys: Readonly<Record<string, string>>;
  /** Raw transport that bypasses the endpoint-map gate and rewrite. */
  fetch: (
    url: string,
    init: { signal: AbortSignal; headers: Record<string, string> },
  ) => Promise<ProbeResponse>;
  storage: {
    read: () => string | null;
    write: (value: string) => void;
  };
  /** Subscribes to the app returning to the foreground. Returns an unsubscribe. */
  subscribeForeground: (onForeground: () => void) => () => void;
  now?: () => number;
  onError?: (error: Error, context: string) => void;
}

/** The service the loaded map is applied to (`EndpointMapService`). */
export interface EndpointMapTarget {
  getDnsClassification: () => Promise<DnsClassification>;
  /** Receives every config built from a newly accepted document. */
  updateConfig: (config: EndpointMapConfig) => void;
}

interface CurrentMap {
  document?: EndpointMapDocument;
  source: EndpointMapSource;
  etag?: string;
  bootstrapHost?: string;
}

type FetchOutcome = 'updated' | 'not-modified' | 'failed';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Hosts to load the map from, in order. Forged DNS never contacts the
 * default host (it would connect to the forged addresses). Clean DNS tries
 * it first; inconclusive DNS tries the bootstrap names first.
 */
export function getEndpointMapHosts(
  classification: DnsClassification,
  bootstrapHosts: readonly string[],
): string[] {
  switch (classification) {
    case 'clean':
      return [CLIENT_CONFIG_HOST, ...bootstrapHosts];
    case 'inconclusive':
      return [...bootstrapHosts, CLIENT_CONFIG_HOST];
    case 'forged':
      return [...bootstrapHosts];
    default: {
      const exhaustive: never = classification;
      return exhaustive;
    }
  }
}

/**
 * Loads the China endpoint map from mm-config-registry at startup, outside
 * ConfigRegistryController (which only polls after unlock, behind a flag).
 *
 * - The initial map is the newer of the persisted last good map and the
 * snapshot bundled in the app, so a cold start never waits on the network.
 * - `start()` fetches once, then again on foreground when due.
 * - The map is fetched through the default client-config host or the
 * bundled bootstrap names (see `getEndpointMapHosts`).
 * - Every document is validated (shape, MetaMask-owned targets, signature
 * once keys are bundled). A rejected or older document keeps the current map.
 */
export class RemoteEndpointMapLoader {
  readonly #deps: RemoteEndpointMapLoaderDeps;

  #current: CurrentMap;

  #inFlight: Promise<void> | undefined;

  #lastAttemptAt: number | undefined;

  #lastSuccessAt: number | undefined;

  #unsubscribe: (() => void) | undefined;

  #target: EndpointMapTarget | undefined;

  constructor(deps: RemoteEndpointMapLoaderDeps) {
    this.#deps = deps;
    this.#current = this.#loadInitial();
  }

  getSource(): EndpointMapSource {
    return this.#current.source;
  }

  getDocument(): EndpointMapDocument | undefined {
    return this.#current.document;
  }

  /** Config for the current map: the service's initial config. */
  buildConfig(): EndpointMapConfig {
    return buildEndpointMapConfig(this.#deps.env, {
      document: this.#current.document,
      bootstrapHost: this.#current.bootstrapHost,
    });
  }

  /**
   * Fetches once and refetches on foreground when due, applying each newly
   * accepted map to `target`. A no-op while the `MM_EDGEONE_*` override is
   * set, since the registry map is ignored then.
   */
  start(target: EndpointMapTarget): void {
    if (this.#unsubscribe || hasEnvChinaOverride(this.#deps.env)) {
      return;
    }
    this.#target = target;
    this.#unsubscribe = this.#deps.subscribeForeground(() => {
      this.refreshIfDue().catch(this.#handleUnexpected('refresh'));
    });
    this.refresh().catch(this.#handleUnexpected('refresh'));
  }

  stop(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
  }

  /** Refetches when the last success is old, or the last failure is not recent. */
  async refreshIfDue(): Promise<void> {
    const now = this.#now();
    const due =
      this.#lastSuccessAt !== undefined
        ? now - this.#lastSuccessAt >= REMOTE_REFRESH_INTERVAL_MS
        : this.#lastAttemptAt === undefined ||
          now - this.#lastAttemptAt >= REMOTE_RETRY_INTERVAL_MS;
    if (due) {
      await this.refresh();
    }
  }

  /** Fetches the map now. Concurrent calls share one request. */
  async refresh(): Promise<void> {
    this.#inFlight ??= this.#run().finally(() => {
      this.#inFlight = undefined;
    });
    return this.#inFlight;
  }

  #now(): number {
    return (this.#deps.now ?? Date.now)();
  }

  #report(error: unknown, context: string): void {
    this.#deps.onError?.(
      error instanceof Error ? error : new Error(String(error)),
      context,
    );
  }

  #handleUnexpected(context: string): (error: unknown) => void {
    return (error: unknown) => this.#report(error, context);
  }

  #validate(raw: unknown, bundled: boolean) {
    return validateEndpointMapDocument(raw, {
      publicKeys: this.#deps.publicKeys,
      bundled,
    });
  }

  #loadInitial(): CurrentMap {
    const snapshot = this.#validate(this.#deps.bundledSnapshot, true);
    if (!snapshot.ok) {
      this.#report(new Error(snapshot.reason), 'snapshot');
    }
    const snapshotMap: CurrentMap = snapshot.ok
      ? { document: snapshot.document, source: 'snapshot' }
      : { source: 'none' };

    const persisted = this.#readPersisted();
    if (!persisted) {
      return snapshotMap;
    }
    const persistedMap: CurrentMap = {
      document: persisted.document,
      source: 'persisted',
      etag: persisted.etag,
      bootstrapHost: persisted.bootstrapHost,
    };
    // An app update can bundle a newer snapshot than the persisted copy.
    const snapshotTimestamp = snapshotMap.document?.timestamp;
    const persistedTimestamp = persisted.document.timestamp ?? 0;
    return snapshotTimestamp !== undefined &&
      snapshotTimestamp > persistedTimestamp
      ? { ...snapshotMap, bootstrapHost: persisted.bootstrapHost }
      : persistedMap;
  }

  #readPersisted(): PersistedRemoteEndpointMap | undefined {
    let raw: string | null;
    try {
      raw = this.#deps.storage.read();
    } catch {
      return undefined;
    }
    if (!raw) {
      return undefined;
    }
    try {
      const value = JSON.parse(raw) as Partial<PersistedRemoteEndpointMap>;
      // Re-validated on every load: storage is not trusted, and the
      // allowlist or the bundled keys may have changed since it was written.
      const result = this.#validate(value.document, false);
      if (!result.ok || typeof value.fetchedAt !== 'number') {
        return undefined;
      }
      return {
        document: result.document,
        fetchedAt: value.fetchedAt,
        etag: typeof value.etag === 'string' ? value.etag : undefined,
        bootstrapHost:
          typeof value.bootstrapHost === 'string'
            ? value.bootstrapHost
            : undefined,
      };
    } catch {
      return undefined;
    }
  }

  #persist(): void {
    const { document, etag, bootstrapHost } = this.#current;
    if (!document) {
      return;
    }
    const value: PersistedRemoteEndpointMap = {
      document,
      etag,
      bootstrapHost,
      fetchedAt: this.#now(),
    };
    try {
      this.#deps.storage.write(JSON.stringify(value));
    } catch (error) {
      this.#report(error, 'persist');
    }
  }

  async #run(): Promise<void> {
    this.#lastAttemptAt = this.#now();
    const bootstrapHosts = parseBootstrapHosts(this.#deps.env);

    let classification: DnsClassification = 'inconclusive';
    try {
      classification =
        (await this.#target?.getDnsClassification()) ?? 'inconclusive';
    } catch {
      classification = 'inconclusive';
    }

    for (const host of getEndpointMapHosts(classification, bootstrapHosts)) {
      // eslint-disable-next-line no-await-in-loop
      const outcome = await this.#fetchFrom(host, bootstrapHosts);
      if (outcome !== 'failed') {
        this.#lastSuccessAt = this.#now();
        return;
      }
    }
  }

  async #fetchFrom(
    host: string,
    bootstrapHosts: readonly string[],
  ): Promise<FetchOutcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (
      this.#current.source === 'remote' ||
      this.#current.source === 'persisted'
    ) {
      if (this.#current.etag) {
        headers['if-none-match'] = this.#current.etag;
      }
    }
    const servedByBootstrap = bootstrapHosts.includes(host);

    try {
      const response = await this.#deps.fetch(
        `https://${host}${ENDPOINT_MAP_PATH}`,
        { signal: controller.signal, headers },
      );

      if (response.status === 304) {
        if (servedByBootstrap && this.#current.bootstrapHost !== host) {
          this.#accept({ ...this.#current, bootstrapHost: host });
        }
        return 'not-modified';
      }
      if (response.status !== 200) {
        return 'failed';
      }

      const payload = await response.json();
      const raw =
        isPlainObject(payload) && 'data' in payload ? payload.data : payload;
      const result = this.#validate(raw, false);
      if (!result.ok) {
        this.#report(
          new Error(`rejected from ${host}: ${result.reason}`),
          'validate',
        );
        return 'failed';
      }

      // A replayed older document (for example an old signed map) never
      // replaces a newer one.
      const currentTimestamp = this.#current.document?.timestamp;
      const nextTimestamp = result.document.timestamp;
      if (
        currentTimestamp !== undefined &&
        (nextTimestamp === undefined || nextTimestamp < currentTimestamp)
      ) {
        this.#report(
          new Error(`rejected from ${host}: older than current map`),
          'validate',
        );
        return 'failed';
      }

      this.#accept({
        document: result.document,
        source: 'remote',
        etag: response.headers?.get('etag') ?? undefined,
        bootstrapHost: servedByBootstrap ? host : this.#current.bootstrapHost,
      });
      return 'updated';
    } catch {
      return 'failed';
    } finally {
      clearTimeout(timer);
    }
  }

  #accept(next: CurrentMap): void {
    this.#current = next;
    this.#persist();
    this.#target?.updateConfig(this.buildConfig());
  }
}
