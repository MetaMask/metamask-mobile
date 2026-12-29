import { RemoteVenueProfileClient } from '../../../app/components/UI/PredictNext/auth/RemoteVenueProfileClient';
import { VENUE_SIGNING_LANES } from '../../../app/components/UI/PredictNext/auth/venueProfileContract';
import { VenueProfileStore } from '../../../app/components/UI/PredictNext/auth/venueProfileStore';
import {
  setVenueProfileResolverForTesting,
  VenueProfileResolver,
  venueProfileSha256,
  type VenueProfileResolverOptions,
} from '../../../app/components/UI/PredictNext/auth/venueSigningProfiles';
import { TEST_VENUE_PROFILE_RAW } from '../../fixtures/predict/venueProfiles';

const DEMO_PROFILE_ID = VENUE_SIGNING_LANES.demo.v1ProfileId;

/** Installs a fresh cached profile and an isolated API response. The
 * profile is v1 unless `profileRaw` names another published version. */
export const installVenueProfileFixture = (
  options: {
    cached?: boolean;
    client?: RemoteVenueProfileClient;
    getPin?: VenueProfileResolverOptions['getPin'];
    profileRaw?: string;
  } = {},
): VenueProfileResolver => {
  const profileRaw = options.profileRaw ?? TEST_VENUE_PROFILE_RAW;
  const version = (JSON.parse(profileRaw) as { version: number }).version;
  let cached: string | null =
    options.cached === false
      ? null
      : JSON.stringify({
          raw: profileRaw,
          floor: 1,
        });
  const fetchFixture: typeof fetch = async () =>
    ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      arrayBuffer: async () => new TextEncoder().encode(profileRaw).buffer,
    }) as unknown as Response;
  const resolver = new VenueProfileResolver({
    profileId: DEMO_PROFILE_ID,
    client:
      options.client ??
      new RemoteVenueProfileClient({
        baseUrl: 'https://predict.example/',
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
    getPin:
      options.getPin ??
      (() => ({
        id: DEMO_PROFILE_ID,
        version,
        sha256: venueProfileSha256(profileRaw),
      })),
  });
  setVenueProfileResolverForTesting(resolver);
  return resolver;
};
