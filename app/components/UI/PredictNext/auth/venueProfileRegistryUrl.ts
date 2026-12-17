/** Registry content is shared by every Predict cluster. */
export const VENUE_PROFILE_REGISTRY_URL =
  'https://client-config.api.cx.metamask.io/v1/config/predict/venue-profiles';

/** A configured override wins; every cluster uses the same registry. */
export const resolveVenueProfileRegistryUrl = (override?: string): string => {
  const configured = override?.trim();
  if (configured) {
    return configured;
  }
  return VENUE_PROFILE_REGISTRY_URL;
};

/** Read at call time so a Metro session picks up `.js.env` after a restart. */
export const getVenueProfileRegistryUrl = (): string =>
  resolveVenueProfileRegistryUrl(process.env.MM_VENUE_PROFILES_URL);
