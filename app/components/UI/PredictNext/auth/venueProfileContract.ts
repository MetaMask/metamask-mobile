/** Shared constants for the registry-delivered venue profile contract.
 *
 * Kept in its own module so the profile parser, the build ceiling, the
 * resolver and onboarding signers can import them without a cycle.
 */
import type { PredictCluster } from '../config/predictClusterUrls';

/** The DSL levels this build renders. */
export const SUPPORTED_DSL = ['dsl-1'] as const;

/** The intents this build signs. */
export type VenueIntentName =
  | 'order.place'
  | 'account.activate'
  | 'funding.deposit';

/** Signing lanes pinned to the Predict API clusters. */
export type VenueSigningLane = 'demo' | 'production';

/** Exact profile ids and authorities for one signing lane. */
export interface VenueSigningLaneContract {
  readonly v1ProfileId: string;
  readonly v1Authority: string;
  readonly v2OnboardingProfileId: string;
  readonly v2OnboardingAuthority: string;
}

/** Shared lane contract. Production and demo never accept each other's
 * profile ids or authorities. */
export const VENUE_SIGNING_LANES: Readonly<
  Record<VenueSigningLane, VenueSigningLaneContract>
> = {
  demo: {
    v1ProfileId: 'kalshi-demo-signing',
    v1Authority: 'demo-api.kalshi.co',
    v2OnboardingProfileId: 'kalshi-demo-signing-v2',
    v2OnboardingAuthority: 'demo-api.kalshi.co',
  },
  production: {
    v1ProfileId: 'kalshi-prod-signing',
    v1Authority: 'api.elections.kalshi.com',
    v2OnboardingProfileId: 'kalshi-prod-signing-v2',
    v2OnboardingAuthority: 'api.elections.kalshi.com',
  },
};

/** Maps a Predict API cluster to its signing lane. Only `prod` selects
 * production; `dev`, `uat` and an unresolved cluster stay on demo. */
export const resolveVenueSigningLane = (
  cluster: PredictCluster | undefined,
): VenueSigningLane => (cluster === 'prod' ? 'production' : 'demo');

export const getVenueSigningLaneContract = (
  cluster: PredictCluster | undefined,
): VenueSigningLaneContract =>
  VENUE_SIGNING_LANES[resolveVenueSigningLane(cluster)];
