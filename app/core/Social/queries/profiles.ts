import { SocialApiError, SocialHttpError } from '../client/SocialApiError';

/** A temporary outage can keep the last response; revoked access cannot. */
export function isTraderDataUnavailable(error: unknown): boolean {
  return (
    (error instanceof SocialApiError && error.kind === 'auth') ||
    (error instanceof SocialHttpError &&
      [401, 403, 404, 410].includes(error.httpStatus))
  );
}
