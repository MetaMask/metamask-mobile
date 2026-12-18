import { HttpError } from '@metamask/controller-utils';

type FailureKind = 'auth' | 'cancellation' | 'timeout' | 'transport' | 'decode';

/** Never retain the original exception: it may include a URL, token or body. */
export class SocialApiError extends Error {
  readonly socialAttempt = true;
  readonly kind: FailureKind;
  /** A dispatched write may have succeeded even if no response arrived. */
  readonly dispatched: boolean;
  readonly deadline: number;

  constructor(kind: FailureKind, dispatched: boolean, deadline: number) {
    super(`Social API ${kind} failure`);
    this.name = 'SocialApiError';
    this.kind = kind;
    this.dispatched = dispatched;
    this.deadline = deadline;
  }
}

/** Keep the HttpError contract used by endpoints to interpret absent data. */
export class SocialHttpError extends HttpError {
  readonly socialAttempt = true;
  readonly kind = 'http';
  readonly deadline: number;

  constructor(status: number, deadline: number) {
    super(status);
    this.deadline = deadline;
  }
}

export function isSocialTimeout(error: unknown): boolean {
  return error instanceof SocialApiError && error.kind === 'timeout';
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
