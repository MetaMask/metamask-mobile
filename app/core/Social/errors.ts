import { HttpError } from '@metamask/controller-utils';

type FailureKind = 'auth' | 'cancellation' | 'transport' | 'encode' | 'decode';

export const POSITION_CLOSED_CUTOFF_ERROR_CODE =
  'SWAP_COMMENT.POSITION_CLOSED_CUTOFF';

/** Never retain the original exception: it may include a URL, token or body. */
export class SocialApiError extends Error {
  readonly kind: FailureKind;
  /** A dispatched write may have succeeded even if no response arrived. */
  readonly dispatched: boolean;

  constructor(kind: FailureKind, dispatched: boolean) {
    super(`Social API ${kind} failure`);
    this.name = 'SocialApiError';
    this.kind = kind;
    this.dispatched = dispatched;
  }
}

/** Keep the HttpError contract used by endpoints to interpret absent data. */
export class SocialHttpError extends HttpError {
  readonly kind = 'http';
  readonly errorCode?: typeof POSITION_CLOSED_CUTOFF_ERROR_CODE;

  constructor(
    status: number,
    errorCode?: typeof POSITION_CLOSED_CUTOFF_ERROR_CODE,
  ) {
    super(status);
    this.errorCode = errorCode;
  }
}

export function isSocialCancellation(error: unknown): boolean {
  return error instanceof SocialApiError && error.kind === 'cancellation';
}

/** Only a response from the Social API can establish a ban or balance failure. */
export function extractSocialHttpStatus(error: unknown): number | undefined {
  return error instanceof SocialHttpError ? error.httpStatus : undefined;
}

/** A temporary outage can keep the last response; revoked access cannot. */
export function isTraderDataUnavailable(error: unknown): boolean {
  return (
    (error instanceof SocialApiError && error.kind === 'auth') ||
    (error instanceof SocialHttpError &&
      [401, 403, 404, 410].includes(error.httpStatus))
  );
}
