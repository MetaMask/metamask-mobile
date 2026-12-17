import { CancelledError } from '@tanstack/react-query';
import { getSocialScope, isSocialReady, type SocialScope } from '../session';

// Focus and retries can run before React disables an observer. Check each
// attempt before the client looks up a bearer, which can initiate sign-in.
export function assertCurrent(scope: SocialScope): void {
  if (scope !== getSocialScope() || !isSocialReady()) {
    throw new CancelledError();
  }
}
