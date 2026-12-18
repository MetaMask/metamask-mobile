import StorageWrapper from '../../../../store/storage-wrapper';

/** Persisted cache for one Predict cluster and profile id. */
export interface PersistedVenueProfiles {
  raw?: string;
  floor: number;
}

export interface VenueProfileStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type VenueProfileEnvironment = 'dev' | 'uat' | 'prod';

export const venueProfileCacheKey = (
  environment: VenueProfileEnvironment,
  profileId: string,
): string => `predict.venue-profiles.${environment}.${profileId}`;

const parseFloor = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value)
    ? Math.max(0, value)
    : 0;

/** Cached content is untrusted. Only the flag can authorize it. */
export class VenueProfileStore {
  readonly #storage: VenueProfileStorage;
  readonly #environment: VenueProfileEnvironment;
  readonly #profileId: string;

  constructor({
    environment,
    profileId,
    storage = StorageWrapper,
  }: {
    environment: VenueProfileEnvironment;
    profileId: string;
    storage?: VenueProfileStorage;
  }) {
    this.#storage = storage;
    this.#environment = environment;
    this.#profileId = profileId;
  }

  async load(): Promise<PersistedVenueProfiles | undefined> {
    let raw: string | null;
    try {
      raw = await this.#storage.getItem(this.#key());
    } catch {
      return undefined;
    }
    if (raw === null) {
      return undefined;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        return undefined;
      }
      const value = parsed as Partial<PersistedVenueProfiles>;
      return {
        raw: typeof value.raw === 'string' ? value.raw : undefined,
        floor: parseFloor(value.floor),
      };
    } catch {
      return undefined;
    }
  }

  async save(value: PersistedVenueProfiles): Promise<void> {
    try {
      await this.#storage.setItem(this.#key(), JSON.stringify(value));
    } catch {
      // A cache write failure only means the next launch re-fetches.
    }
  }

  async clear(): Promise<void> {
    try {
      await this.#storage.removeItem(this.#key());
    } catch {
      // Nothing to do: the cache is an optimization.
    }
  }

  #key(): string {
    return venueProfileCacheKey(this.#environment, this.#profileId);
  }
}
