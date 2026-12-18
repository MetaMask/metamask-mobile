import { ensureError } from '#app/util/errorUtils';

/** Normalise react-query error values for UI use only. */
export function formatSocialQueryErrorMessage(error: unknown): string | null {
  return error ? ensureError(error).message : null;
}
