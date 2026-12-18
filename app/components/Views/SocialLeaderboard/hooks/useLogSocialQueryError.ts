import { useEffect, useEffectEvent } from 'react';
import {
  reportSocialFailure,
  type SocialFailureContext,
} from '#app/util/social/socialServiceTelemetry';

// Multiple React Query observers receive the same error instance.
const reportedQueryErrors = new WeakSet<object>();

export function useLogSocialQueryError(
  error: unknown,
  context: SocialFailureContext,
): void {
  const report = useEffectEvent((failure: unknown) =>
    reportSocialFailure(failure, context),
  );
  useEffect(() => {
    if (!error) {
      return;
    }
    if (typeof error === 'object') {
      if (reportedQueryErrors.has(error)) {
        return;
      }
      reportedQueryErrors.add(error);
    }
    report(error);
  }, [error]);
}
