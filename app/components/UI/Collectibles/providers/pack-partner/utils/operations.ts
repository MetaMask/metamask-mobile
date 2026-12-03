import type { PackPartnerPackOperation } from '../types/packPartner';

/** Optional fields a transition may set or remove. */
const PATCHABLE_OPTIONAL_KEYS = [
  'transaction',
  'signature',
  'turboPayoutAmount',
  'mint',
  'result',
] as const satisfies readonly (keyof PackPartnerPackOperation)[];

/**
 * A transition: the new status, plus optional fields to set (a value) or to
 * remove (`undefined`). Required fields other than the status never change.
 */
export type OperationPatch = Pick<PackPartnerPackOperation, 'status'> &
  Partial<
    Pick<PackPartnerPackOperation, (typeof PATCHABLE_OPTIONAL_KEYS)[number]>
  >;

/**
 * Applies a transition. Undefined patch values remove the field, and the
 * previous error is cleared.
 *
 * @param operation - Current operation.
 * @param patch - New status and optional fields to change.
 * @param now - Epoch ms, stored as `updatedAt`.
 * @returns The new operation.
 */
export const patchOperation = (
  operation: PackPartnerPackOperation,
  patch: OperationPatch,
  now: number,
): PackPartnerPackOperation => {
  const { error: _error, ...current } = operation;
  const next: PackPartnerPackOperation = {
    ...current,
    ...patch,
    updatedAt: now,
  };
  PATCHABLE_OPTIONAL_KEYS.forEach((key) => {
    if (next[key] === undefined) {
      delete next[key];
    }
  });
  return next;
};
