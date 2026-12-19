import {
  PERPS_ERROR_CODES,
  type CancelOrdersResult,
  type ClosePositionsResult,
} from '@metamask/perps-controller';

/** A missing venue acknowledgement takes precedence over success/failure counts. */
export function hasUnconfirmedSubmission(
  result: CancelOrdersResult | ClosePositionsResult,
): boolean {
  const { results = [], failures = [] } = result;
  const code = PERPS_ERROR_CODES.BATCH_SUBMISSION_UNCONFIRMED;
  return (
    result.error === code ||
    ('errorCode' in result && result.errorCode === code) ||
    failures.some((failure) => failure.error === code) ||
    results.some(
      (item) =>
        item.error === code || ('errorCode' in item && item.errorCode === code),
    )
  );
}
