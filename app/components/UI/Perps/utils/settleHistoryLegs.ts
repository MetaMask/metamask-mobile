import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';

/**
 * Awaits independent history reads so one failing read (e.g. one venue in
 * aggregated mode) does not blank the others. Failed reads are reported to
 * Sentry and return `undefined`; it only throws when every read failed.
 *
 * @param legs - Named history reads, started by the caller.
 * @param context - Label used in the reported error message.
 * @param onFailure - Optional callback for callers that surface failed reads.
 * @returns The resolved value of each leg, `undefined` for failed ones.
 */
export async function settleHistoryLegs<
  Legs extends Record<string, Promise<unknown>>,
>(
  legs: Legs,
  context: string,
  onFailure?: (name: Extract<keyof Legs, string>) => void,
): Promise<{ [K in keyof Legs]: Awaited<Legs[K]> | undefined }> {
  const names = Object.keys(legs) as Extract<keyof Legs, string>[];
  const results = await Promise.allSettled(Object.values(legs));

  const failures = results.flatMap((result, index) =>
    result.status === 'rejected' ? [{ name: names[index], result }] : [],
  );
  failures.forEach(({ name, result }) => {
    onFailure?.(name);
    Logger.error(ensureError(result.reason), {
      message: `${context} ${name} failed`,
    });
  });
  if (failures.length === results.length) {
    throw failures[0].result.reason;
  }

  return Object.fromEntries(
    results.map((result, index) => [
      names[index],
      result.status === 'fulfilled' ? result.value : undefined,
    ]),
  ) as { [K in keyof Legs]: Awaited<Legs[K]> | undefined };
}
