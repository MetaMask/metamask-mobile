import { Platform } from 'react-native';
import { sha256 } from '@noble/hashes/sha2';

import packageJSON from '../../../../../package.json';
import Logger from '../../../../util/Logger';
import type { RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import type { SigningProfilePin } from '../config/predictConfig';
import {
  selectSigningProfilePin,
  isSigningFlagFresh,
} from '../selectors/predictConfig';
import { applyVenueProfileCeiling } from './venueProfileCeiling';
import { getVenueSigningLaneContract } from './venueProfileContract';
import { RemoteVenueProfileClient } from './RemoteVenueProfileClient';
import {
  getPredictApiUrl,
  getPredictCluster,
} from '../config/predictClusterUrls';
import { VenueProfileStore } from './venueProfileStore';

export { SUPPORTED_DSL, type VenueIntentName } from './venueProfileContract';
export type {
  BodyField,
  HttpRfc9421Payload,
  Intent,
  ReadPattern,
  Shape,
  SigningProfile,
  Source,
  Transform,
} from './signing/profileSchema';

import type { SigningProfile } from './signing/profileSchema';

export const VENUE_PROFILE_ACQUISITION_TIMEOUT_MS = 10_000;
const INVALID_PROFILE_RETRY_MS = 30_000;

/** Aborts `run` and gives up after `ms`; a callee that ignores its signal
 * still cannot hold the caller open. */
const withDeadline = async <Value>(
  run: (signal: AbortSignal) => Promise<Value>,
  ms: number,
): Promise<Value> =>
  new Promise<Value>((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error('venue_profile_deadline_exceeded'));
    }, ms);
    run(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

/** The `Venue-Authorization` header name. Onboarding uses the same header
 * name with its own lane-pinned v2 envelope. */
export const VENUE_AUTHORIZATION_HEADER = 'Venue-Authorization';

/** Header naming the venue GET a signed read covers: `<path>` or
 * `<path>?<query>`, exactly the signed `@path` and `@query` bytes. */
export const VENUE_READ_HEADER = 'venue-read';

/** The longest raw query the phone signs. predict-api proposes nothing
 * longer. */
export const MAX_READ_QUERY_LENGTH = 2048;

/** One resolved profile and the hash of the bytes it came from. */
export interface VenueProfileSnapshot {
  readonly profile: SigningProfile;
  readonly version: number;
  /** base64url SHA-256 over the exact raw profile bytes. */
  readonly sha256: string;
}

/**
 * The RFC 9421 covered components for one request, from the profile's
 * implementation. The phone and predict-api agree on this list.
 */
export const coveredComponents = (
  profile: SigningProfile,
  method: string,
): readonly string[] => {
  const { headers } = profile.implementation.params;
  const read = [
    '@method',
    '@authority',
    '@path',
    '@query',
    'authorization',
    headers.requestId,
    headers.key,
    headers.salt,
  ];
  return method === 'GET'
    ? read
    : [...read, 'content-digest', 'content-type', 'idempotency-key'];
};

/** RFC 3986 path and query characters only: nothing that could break a
 * line of the RFC 9421 signing base, and no fragment. */
const URI_SAFE = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/%?]*$/u;

/**
 * L1 read check: the phone signs a server-proposed GET only if it matches
 * `reads.allow` — method plus a path pattern where a `{param}` segment
 * matches exactly one non-empty path segment — the path stays within
 * `maxPathLength`, the query within `MAX_READ_QUERY_LENGTH`, and both are
 * plain URI characters. Decoded segments cannot be `.` or `..`, contain
 * separators, or retain escapes that another decoder could reinterpret.
 * The server runs the same check before it proposes or relays, so the two
 * sides agree on what is signable.
 */
export const readAllowed = (
  profile: SigningProfile,
  proposed: { method: string; path: string; query: string },
): boolean => {
  if (proposed.method !== 'GET') {
    return false;
  }
  if (
    proposed.path.length > profile.reads.maxPathLength ||
    proposed.query.length > MAX_READ_QUERY_LENGTH ||
    !URI_SAFE.test(proposed.path) ||
    !URI_SAFE.test(proposed.query) ||
    proposed.path.includes('?') ||
    proposed.query.includes('?') ||
    proposed.path.split('/').some((segment) => {
      try {
        const decoded = decodeURIComponent(segment);
        return (
          decoded === '.' ||
          decoded === '..' ||
          !URI_SAFE.test(decoded) ||
          /[/%?]/u.test(decoded)
        );
      } catch {
        return true;
      }
    })
  ) {
    return false;
  }
  return profile.reads.allow.some((entry) => {
    if (entry.method !== proposed.method) {
      return false;
    }
    return patternToRegExp(entry.path).test(proposed.path);
  });
};

function patternToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('/')
    .map((segment) => {
      if (segment.startsWith('{') && segment.endsWith('}')) {
        return '[^/]+';
      }
      // Regex metacharacters in literal segments stay literal.
      return segment.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    })
    .join('/');
  return new RegExp(`^${source}$`, 'u');
}

/** base64url SHA-256 over the raw profile bytes, unpadded. */
export const venueProfileSha256 = (raw: string | Uint8Array): string => {
  let encoded = Buffer.from(
    sha256(typeof raw === 'string' ? new TextEncoder().encode(raw) : raw),
  )
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  while (encoded.endsWith('=')) {
    encoded = encoded.slice(0, -1);
  }
  return encoded;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/* ------------------------------------------------------------------ */
/* Payload validation                                                  */
/* ------------------------------------------------------------------ */

const isScalar = (value: unknown): value is string | number | boolean =>
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean';

const validateShape = (value: unknown): boolean => {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.kind) {
    case 'opaque':
      return typeof value.maxLength === 'number' && value.maxLength > 0;
    case 'decimal':
      return (
        typeof value.scale === 'number' &&
        value.scale > 0 &&
        (value.min === undefined || typeof value.min === 'string') &&
        (value.max === undefined || typeof value.max === 'string')
      );
    case 'int':
      return (
        (value.min === undefined || typeof value.min === 'number') &&
        (value.max === undefined || typeof value.max === 'number')
      );
    case 'oneOf':
      return Array.isArray(value.values) && value.values.every(isScalar);
    case 'time':
      return (
        (value.unit === 's' || value.unit === 'ms') &&
        typeof value.maxAgeSec === 'number' &&
        typeof value.maxAheadSec === 'number'
      );
    case 'uuid-v4':
      return true;
    case 'array':
      return (
        validateShape(value.of) &&
        typeof value.maxItems === 'number' &&
        value.maxItems > 0
      );
    default:
      return false;
  }
};

const validateSource = (value: unknown): boolean => {
  if (!isRecord(value)) {
    return false;
  }
  if ('const' in value) {
    return (
      isScalar(value.const) ||
      (Array.isArray(value.const) && value.const.every(isScalar))
    );
  }
  if ('input' in value) {
    return (
      typeof value.input === 'string' &&
      value.input.length > 0 &&
      (value.shape === undefined || validateShape(value.shape)) &&
      (value.transform === undefined ||
        ['trim', 'decimal-fixed-2', 'decimal-fixed-4'].includes(
          value.transform as string,
        ))
    );
  }
  if ('map' in value) {
    return (
      isRecord(value.map) &&
      Array.isArray(value.map.inputs) &&
      value.map.inputs.every(
        (name: unknown): name is string => typeof name === 'string',
      ) &&
      value.map.inputs.length > 0 &&
      isRecord(value.map.table) &&
      Object.values(value.map.table).every(
        (entry): entry is string | boolean =>
          typeof entry === 'string' || typeof entry === 'boolean',
      )
    );
  }
  if ('value' in value) {
    return (
      typeof value.value === 'string' &&
      value.value.length > 0 &&
      (value.shape === undefined || validateShape(value.shape))
    );
  }
  return false;
};

/** The invariants this build implements (`profileTemplates.ts`). Declared
 * ahead of the validators that read it: trusting a profile's invariant list
 * is what makes an unknown one a load-time refusal rather than a signing-time
 * surprise. */
const KNOWN_INVARIANTS: Record<string, true> = {
  'binary-limit-order-v1': true,
};

const PATH_PATTERN = /^\/[a-z0-9/{}_-]+$/iu;

const validateHttpRfc9421Payload = (
  value: Record<string, unknown>,
): boolean => {
  if (
    (value.method !== 'GET' && value.method !== 'POST') ||
    typeof value.path !== 'string' ||
    !PATH_PATTERN.test(value.path)
  ) {
    return false;
  }
  if (
    value.pathParams !== undefined &&
    (!isRecord(value.pathParams) ||
      !Object.values(value.pathParams).every(validateSource))
  ) {
    return false;
  }
  if (
    value.query !== undefined &&
    (!Array.isArray(value.query) ||
      !value.query.every(
        (entry: unknown) =>
          isRecord(entry) &&
          typeof entry.key === 'string' &&
          entry.key.length > 0 &&
          validateSource(entry.value) &&
          (entry.optional === undefined || typeof entry.optional === 'boolean'),
      ))
  ) {
    return false;
  }
  if (value.body !== undefined) {
    if (
      !isRecord(value.body) ||
      !Array.isArray(value.body.json) ||
      value.body.json.length === 0 ||
      !value.body.json.every(
        (field: unknown) =>
          isRecord(field) &&
          typeof field.key === 'string' &&
          field.key.length > 0 &&
          validateSource(field.value),
      ) ||
      typeof value.body.maxBytes !== 'number' ||
      value.body.maxBytes <= 0
    ) {
      return false;
    }
  }
  if (
    value.idempotencyKey !== undefined &&
    !validateSource(value.idempotencyKey)
  ) {
    return false;
  }
  // Invariants are code in this build: an unknown one is refused at load,
  // never at signing time.
  if (
    value.invariants !== undefined &&
    (!Array.isArray(value.invariants) ||
      !value.invariants.every(
        (entry: unknown) =>
          isRecord(entry) &&
          typeof entry.implementation === 'string' &&
          KNOWN_INVARIANTS[entry.implementation] === true &&
          (entry.params === undefined || isRecord(entry.params)),
      ))
  ) {
    return false;
  }
  return true;
};

const validatePayload = (value: unknown): boolean => {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.kind) {
    case 'http-rfc9421':
      return validateHttpRfc9421Payload(value);
    // Declared, opaque to this renderer: the DSL refuses to use one.
    case 'eip712':
    case 'evm-calls':
      return true;
    default:
      return false;
  }
};

/** One intent: a non-empty id, non-empty payload names, and a per-intent
 * confirm whose sign limit is a positive safe integer. */
const validateIntent = (intent: unknown): boolean =>
  isRecord(intent) &&
  typeof intent.id === 'string' &&
  intent.id.length > 0 &&
  Array.isArray(intent.payloads) &&
  intent.payloads.length > 0 &&
  intent.payloads.every(
    (name: unknown): name is string =>
      typeof name === 'string' && name.length > 0,
  ) &&
  isRecord(intent.confirm) &&
  intent.confirm.kind === 'per-intent' &&
  typeof intent.confirm.signLimit === 'number' &&
  Number.isSafeInteger(intent.confirm.signLimit) &&
  intent.confirm.signLimit >= 1 &&
  (intent.invariant === undefined ||
    KNOWN_INVARIANTS[intent.invariant as string] === true);

/** Reads: allow patterns and a path-length ceiling. Every signer needs them. */
const validateReads = (reads: unknown): boolean => {
  if (!isRecord(reads) || !Array.isArray(reads.allow)) {
    return false;
  }
  const allowValid = reads.allow.every(
    (entry: unknown) =>
      isRecord(entry) &&
      entry.method === 'GET' &&
      typeof entry.path === 'string' &&
      PATH_PATTERN.test(entry.path),
  );
  return (
    allowValid &&
    typeof reads.maxPathLength === 'number' &&
    reads.maxPathLength >= 1
  );
};

/** The RFC 9421 parameters this build signs under. Signing is impossible
 * without them, so a profile lacking them is refused at load. */
const validateImplementation = (implementation: unknown): boolean => {
  if (
    !isRecord(implementation) ||
    implementation.id !== 'device-p256-rfc9421-v1'
  ) {
    return false;
  }
  const params = implementation.params;
  if (!isRecord(params) || !isRecord(params.headers)) {
    return false;
  }
  const { headers } = params;
  return (
    typeof params.authority === 'string' &&
    typeof params.label === 'string' &&
    typeof params.tag === 'string' &&
    typeof params.lifetimeSec === 'number' &&
    typeof params.tokenScheme === 'string' &&
    typeof headers.requestId === 'string' &&
    typeof headers.key === 'string' &&
    typeof headers.salt === 'string' &&
    typeof params.maxSignatures === 'number'
  );
};

/** Structural validation of one profile body. Unknown top-level keys are
 * ignored: the API may add fields this build does not read. */
export function validateSigningProfile(
  value: unknown,
): SigningProfile | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { id, version, minDsl, venue, intents, payloads } = value;
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    typeof minDsl !== 'string' ||
    typeof venue !== 'string'
  ) {
    return undefined;
  }
  if (
    !Array.isArray(intents) ||
    intents.length === 0 ||
    !intents.every(validateIntent)
  ) {
    return undefined;
  }
  // Payloads: every named one present and valid.
  if (!isRecord(payloads)) {
    return undefined;
  }
  const named = (intents as { payloads: string[] }[]).flatMap(
    (intent) => intent.payloads,
  );
  if (!named.every((name) => validatePayload(payloads[name]))) {
    return undefined;
  }
  if (
    !validateReads(value.reads) ||
    !validateImplementation(value.implementation)
  ) {
    return undefined;
  }
  return value as unknown as SigningProfile;
}

/* ------------------------------------------------------------------ */
/* Resolver                                                            */
/* ------------------------------------------------------------------ */

export interface VenueProfileResolverOptions {
  profileId: string;
  getPin: () => SigningProfilePin | undefined;
  refreshFlags?: (force: boolean) => Promise<void>;
  isAuthorizationStale?: () => boolean;
  client?: Pick<RemoteVenueProfileClient, 'fetchProfile'>;
  store?: VenueProfileStore;
  log?: (message: string, reason: string) => void;
}

// The lane fixes the ID before any comparison. A version alone is never enough.
const matches = (
  candidate: Pick<SigningProfilePin, 'version' | 'sha256'> | undefined,
  pin: SigningProfilePin,
): boolean =>
  candidate?.version === pin.version && candidate.sha256 === pin.sha256;

/** The cache supplies bytes, never authority. Re-read the flag even for
 * snapshots captured before an async approval, token refresh or signature. */
export class VenueProfileResolver {
  readonly #options: VenueProfileResolverOptions;
  #loading?: Promise<void>;
  #pending?: {
    pin: SigningProfilePin;
    request: Promise<void>;
    controller: AbortController;
    waiters: number;
  };
  #refused?: { pin: SigningProfilePin; at: number };
  #saving = Promise.resolve();
  #floor = 0;
  #raw?: string;
  #snapshot?: VenueProfileSnapshot;

  constructor(options: VenueProfileResolverOptions) {
    this.#options = options;
  }

  #refuse(reason: string): undefined {
    const log =
      this.#options.log ??
      ((message: string, code: string) => Logger.log(message, code));
    log('PredictNext: venue profile refused', reason);
    return undefined;
  }

  #pin(): SigningProfilePin | undefined {
    const pin = this.#options.getPin();
    if (!pin) {
      return this.#refuse(
        this.#options.isAuthorizationStale?.()
          ? 'authorization_stale'
          : 'authorization_unavailable',
      );
    }
    if (pin.id !== this.#options.profileId) {
      return this.#refuse('profile_lane_mismatch');
    }
    if (pin.version < this.#floor) {
      return this.#refuse('profile_below_floor');
    }
    return pin;
  }

  async #loadOnce(): Promise<void> {
    this.#loading ??= this.#load().catch((error: unknown) => {
      this.#loading = undefined;
      throw error;
    });
    return this.#loading;
  }

  async #load(): Promise<void> {
    const saved = await this.#options.store?.load();
    this.#floor = saved?.floor ?? 0;
    this.#raw = saved?.raw;
  }

  #verify(
    bytes: Uint8Array,
    pin: SigningProfilePin,
    source: 'cache' | 'api',
  ): VenueProfileSnapshot | undefined {
    if (venueProfileSha256(bytes) !== pin.sha256) {
      // Disk may still hold the previous release's profile.
      return this.#refuse(source === 'cache' ? 'cache_miss' : 'hash_mismatch');
    }
    try {
      const raw = new TextDecoder('utf-8', {
        fatal: true,
        ignoreBOM: true,
      }).decode(bytes);
      const profile = validateSigningProfile(JSON.parse(raw));
      if (
        !profile ||
        profile.id !== pin.id ||
        profile.version !== pin.version
      ) {
        return this.#refuse('profile_malformed');
      }
      if (!applyVenueProfileCeiling(profile).ok) {
        return this.#refuse('profile_ceiling');
      }
      this.#raw = raw;
      this.#snapshot = { profile, version: pin.version, sha256: pin.sha256 };
      return this.#snapshot;
    } catch {
      return this.#refuse('profile_malformed');
    }
  }

  async resolve(): Promise<VenueProfileSnapshot | undefined> {
    await this.#loadOnce();
    const pin = this.#pin();
    return pin && this.#cached(pin);
  }

  #cached(pin: SigningProfilePin): VenueProfileSnapshot | undefined {
    if (matches(this.#snapshot, pin)) {
      return this.#snapshot;
    }
    if (this.#snapshot || !this.#raw) {
      return undefined;
    }
    const raw = this.#raw;
    this.#raw = undefined;
    return this.#verify(new TextEncoder().encode(raw), pin, 'cache');
  }

  isSnapshotEligible(snapshot: VenueProfileSnapshot): boolean {
    const pin = this.#pin();
    return !!pin && snapshot === this.#snapshot && matches(snapshot, pin);
  }

  async ensure(forceFlags = false): Promise<VenueProfileSnapshot | undefined> {
    try {
      return await withDeadline(async (signal) => {
        await this.#loadOnce();
        if (signal.aborted) return undefined;
        await this.#options.refreshFlags?.(forceFlags);
        if (signal.aborted) return undefined;
        const pin = this.#pin();
        if (!pin) return undefined;
        const cached = this.#cached(pin);
        const { client } = this.#options;
        if (cached || !client) return cached;
        if (this.#refused && matches(this.#refused.pin, pin)) {
          const age = Date.now() - this.#refused.at;
          if (age >= 0 && age < INVALID_PROFILE_RETRY_MS) return undefined;
        }
        await this.#waitForDownload(client, pin, signal);
        return this.resolve();
      }, VENUE_PROFILE_ACQUISITION_TIMEOUT_MS);
    } catch {
      return this.#refuse(
        this.#options.isAuthorizationStale?.()
          ? 'authorization_stale'
          : 'profile_fetch_failed',
      );
    }
  }

  /** Each caller owns its deadline. Only the last one out cancels the GET. */
  async #waitForDownload(
    client: Pick<RemoteVenueProfileClient, 'fetchProfile'>,
    pin: SigningProfilePin,
    signal: AbortSignal,
  ): Promise<void> {
    if (!this.#pending || !matches(this.#pending.pin, pin)) {
      const controller = new AbortController();
      this.#pending = {
        pin,
        controller,
        waiters: 0,
        request: this.#download(client, pin, controller.signal),
      };
    }
    const pending = this.#pending;
    pending.waiters += 1;
    const leave = (): void => {
      pending.waiters -= 1;
      if (pending.waiters === 0) {
        if (this.#pending === pending) this.#pending = undefined;
        if (signal.aborted) pending.controller.abort();
      }
    };
    signal.addEventListener('abort', leave, { once: true });
    try {
      await pending.request;
    } finally {
      signal.removeEventListener('abort', leave);
      if (!signal.aborted) leave();
    }
  }

  async #download(
    client: Pick<RemoteVenueProfileClient, 'fetchProfile'>,
    pin: SigningProfilePin,
    signal: AbortSignal,
  ): Promise<void> {
    const bytes = await client.fetchProfile({
      id: pin.id,
      version: pin.version,
      signal,
    });
    if (signal.aborted || !matches(this.#pin(), pin)) return;
    if (!this.#verify(bytes, pin, 'api')) {
      this.#refused = { pin, at: Date.now() };
      return;
    }
    this.#refused = undefined;
    await this.#persist();
  }

  async refresh(reason?: 'refusal'): Promise<void> {
    await this.ensure(reason === 'refusal');
  }

  async confirmVenueProfileVersion(version: number): Promise<void> {
    await this.#loadOnce();
    if (!Number.isSafeInteger(version) || version <= this.#floor) {
      return;
    }
    this.#floor = version;
    await this.#persist();
  }

  async #persist(): Promise<void> {
    // A slow download write must not overwrite a later accepted mutation.
    this.#saving = this.#saving.then(async () => {
      await this.#options.store?.save({ floor: this.#floor, raw: this.#raw });
    });
    await this.#saving;
  }
}

/* ------------------------------------------------------------------ */
/* App-wide instance                                                   */
/* ------------------------------------------------------------------ */

interface VenueProfileFlags {
  isBasicFunctionalityEnabled: () => boolean;
  getState: () => RemoteFeatureFlagControllerState;
  refresh: () => Promise<void>;
}

// Engine batches Redux updates. Read the controller itself so a removed pin
// cannot authorize another signature while the Redux mirror catches up.
let flags: VenueProfileFlags | undefined;
export const configureVenueProfileFlags = (source: VenueProfileFlags): void => {
  flags = source;
};

let defaultResolver: VenueProfileResolver | undefined;
let activeResolver: VenueProfileResolver | undefined;

const getDefaultResolver = (): VenueProfileResolver => {
  if (!defaultResolver) {
    const environment = getPredictCluster();
    const profileId = getVenueSigningLaneContract(environment).v1ProfileId;
    const storageEnvironment = process.env.MM_PREDICT_API_URL
      ? undefined
      : environment;
    // The controller shares the HTTP call, but its joiners can return before
    // the first caller has published the new cache timestamp and flags.
    let refreshing: Promise<void> | undefined;
    defaultResolver = new VenueProfileResolver({
      getPin: () =>
        flags?.isBasicFunctionalityEnabled()
          ? selectSigningProfilePin(flags.getState())
          : undefined,
      isAuthorizationStale: () => {
        if (!flags?.isBasicFunctionalityEnabled()) return false;
        const { cacheTimestamp } = flags.getState();
        return cacheTimestamp > 0 && !isSigningFlagFresh(cacheTimestamp);
      },
      refreshFlags: async (force) => {
        if (
          flags?.isBasicFunctionalityEnabled() &&
          (force || !isSigningFlagFresh(flags.getState().cacheTimestamp))
        ) {
          refreshing ??= flags.refresh().finally(() => {
            refreshing = undefined;
          });
          await refreshing;
        }
      },
      client: new RemoteVenueProfileClient({
        baseUrl: getPredictApiUrl(),
        clientVersion: packageJSON.version,
        clientPlatform: Platform.OS,
        fetch: globalThis.fetch.bind(globalThis),
      }),
      store: storageEnvironment
        ? new VenueProfileStore({
            environment: storageEnvironment,
            profileId,
          })
        : undefined,
      profileId,
    });
  }
  return defaultResolver;
};

const getResolver = (): VenueProfileResolver =>
  activeResolver ?? getDefaultResolver();

/** The resolved profile snapshot, or undefined when nothing is admitted. */
export const resolveVenueProfile = async (): Promise<
  VenueProfileSnapshot | undefined
> => getResolver().resolve();

/** Uses cached downloads first, then acquires a missing profile once. */
export const ensureVenueProfile = async (): Promise<
  VenueProfileSnapshot | undefined
> => getResolver().ensure();

/** Synchronous signing guard for a previously captured snapshot. */
export const isVenueProfileSnapshotEligible = (
  snapshot: VenueProfileSnapshot,
): boolean => getResolver().isSnapshotEligible(snapshot);

/** The resolved profile. Callers that need the hash use
 * `resolveVenueProfile()` and pin that object. */
export const loadVenueProfile = async (): Promise<SigningProfile | undefined> =>
  (await getResolver().resolve())?.profile;

/** Warm the selected tuple. Verified bytes need no periodic download. */
export const refreshVenueProfile = async (
  reason?: 'refusal',
): Promise<void> => {
  await getResolver().refresh(reason);
};

/** Records the profile version accepted for a signed mutation. */
export const confirmVenueProfileVersion = async (
  version: number,
): Promise<void> => getResolver().confirmVenueProfileVersion(version);

/** Test seam: replace the app-wide resolver. */
export const setVenueProfileResolverForTesting = (
  resolver: VenueProfileResolver | undefined,
): void => {
  activeResolver = resolver;
};
