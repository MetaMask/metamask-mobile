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
