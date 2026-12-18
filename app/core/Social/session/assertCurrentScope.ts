import { CancelledError } from '@tanstack/react-query';
import { isCurrentScope } from './lifecycle';
import type { SocialScope } from './viewer';

// Focus and retries can run before React disables an observer. Check each
// attempt before the client looks up a bearer, which can initiate sign-in.
export function assertCurrentScope(scope: SocialScope): void {
  if (!isCurrentScope(scope)) {
    throw new CancelledError();
  }
}
