/**
 * MoonPay (Iron) autoramp transaction statuses, as returned raw by
 * NeoBankService. Single source of truth for deciding whether a VBA deposit is
 * still in flight, completed or failed, so UI and analytics cannot drift.
 */

export const AUTORAMP_COMPLETED_STATUS = 'Completed';

export const AUTORAMP_BELOW_MINIMUM_STATUS = 'RejectedMinAmount';

/** MoonPay refused the deposit (compliance or below the minimum amount). */
export const AUTORAMP_REJECTED_STATUSES: ReadonlySet<string> = new Set([
  'RejectedAml',
  'RejectedFraud',
  AUTORAMP_BELOW_MINIMUM_STATUS,
]);

/** Vendor statuses that mean the transaction failed, as reported to analytics. */
export const AUTORAMP_FAILED_STATUSES: ReadonlySet<string> = new Set([
  'Failed',
  ...AUTORAMP_REJECTED_STATUSES,
]);

/** Failed from the user's point of view: also includes a cancelled deposit. */
export const AUTORAMP_UNSUCCESSFUL_STATUSES: ReadonlySet<string> = new Set([
  ...AUTORAMP_FAILED_STATUSES,
  'Cancelled',
]);

/** Statuses that are no longer in flight and will not change again. */
export const AUTORAMP_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  AUTORAMP_COMPLETED_STATUS,
  ...AUTORAMP_UNSUCCESSFUL_STATUSES,
]);

export function isAutorampCompletedStatus(status: string): boolean {
  return status === AUTORAMP_COMPLETED_STATUS;
}

export function isAutorampBelowMinimumStatus(status: string): boolean {
  return status === AUTORAMP_BELOW_MINIMUM_STATUS;
}

export function isAutorampFailedStatus(status: string): boolean {
  return AUTORAMP_UNSUCCESSFUL_STATUSES.has(status);
}

export function isAutorampTerminalStatus(status: string): boolean {
  return AUTORAMP_TERMINAL_STATUSES.has(status);
}
