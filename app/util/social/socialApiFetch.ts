import AppConstants from '../../core/AppConstants';
import Engine from '../../core/Engine';

type SocialApiFetchInit = Omit<RequestInit, 'headers'> & {
  headers?: Record<string, string>;
};

/** Absolute URL of a social API path, on `SOCIAL_API_URL` without its trailing slash. */
export const getSocialApiUrl = (path: string): string =>
  `${AppConstants.SOCIAL_API_URL.replace(/\/$/, '')}${path}`;

/**
 * `fetch` against the social API (`SOCIAL_API_URL`) with the viewer's bearer
 * token in the `Authorization` header.
 *
 * Rejects without calling the API when no token can be had, so a missing
 * session surfaces as the auth error. The caller handles the response.
 */
export const socialApiFetch = async (
  path: string,
  init: SocialApiFetchInit = {},
): Promise<Response> => {
  const token = await Engine.controllerMessenger.call(
    'AuthenticationController:getBearerToken',
  );
  return fetch(getSocialApiUrl(path), {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
};
