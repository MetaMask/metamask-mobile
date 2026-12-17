import { RemoteVenueProfileClient } from '../../../app/components/UI/PredictNext/auth/RemoteVenueProfileClient';
import { VENUE_SIGNING_LANES } from '../../../app/components/UI/PredictNext/auth/venueProfileContract';
import { VenueProfileStore } from '../../../app/components/UI/PredictNext/auth/venueProfileStore';
import {
  setVenueProfileResolverForTesting,
  VenueProfileResolver,
  type VenueProfileResolverOptions,
} from '../../../app/components/UI/PredictNext/auth/venueSigningProfiles';
import {
  TEST_VENUE_PROFILE_RAW,
  TEST_VENUE_REVOKED_RAW,
} from '../../fixtures/predict/venueProfiles';

const DEMO_PROFILE_ID = VENUE_SIGNING_LANES.demo.v1ProfileId;

/** Installs a fresh cached profile and an isolated registry response. The
 * profile is v1 unless `profileRaw` names another published version. */
export const installVenueProfileFixture = (
  options: {
    cached?: boolean;
    client?: RemoteVenueProfileClient;
    getSigningProfile?: VenueProfileResolverOptions['getSigningProfile'];
    profileRaw?: string;
  } = {},
): VenueProfileResolver => {
  const profileRaw = options.profileRaw ?? TEST_VENUE_PROFILE_RAW;
  const version = (JSON.parse(profileRaw) as { version: number }).version;
  let cached: string | null =
    options.cached === false
      ? null
      : JSON.stringify({
          targetVersion: version,
          revokedRaw: TEST_VENUE_REVOKED_RAW,
          profiles: { [String(version)]: profileRaw },
          floor: 1,
          fetchedAt: Date.now(),
        });
  const fetchFixture: typeof fetch = async (input) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const body = url.endsWith('/revoked') ? TEST_VENUE_REVOKED_RAW : profileRaw;
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      arrayBuffer: async () => new TextEncoder().encode(body).buffer,
    } as unknown as Response;
  };
  const resolver = new VenueProfileResolver({
    profileId: DEMO_PROFILE_ID,
    client:
      options.client ??
      new RemoteVenueProfileClient({
        baseUrl: 'https://registry.example/',
        clientVersion: 'test',
        clientPlatform: 'ios',
        fetch: fetchFixture,
      }),
    store: new VenueProfileStore({
      environment: 'dev',
      profileId: DEMO_PROFILE_ID,
      storage: {
        getItem: async () => cached,
        setItem: async (_key, value) => {
          cached = value;
        },
        removeItem: async () => {
          cached = null;
        },
      },
    }),
    getSigningProfile:
      options.getSigningProfile ??
      (async () => ({ id: DEMO_PROFILE_ID, version })),
  });
  setVenueProfileResolverForTesting(resolver);
  return resolver;
};
