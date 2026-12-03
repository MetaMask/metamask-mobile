/**
 * Deposits whose progress a deposit toast already announced to screen
 * readers in this app session. `DepositStatusLine` reads it so the same
 * deposit is not announced twice: once by the app-wide toast and again by
 * the status line on a focused Predict screen.
 */
const announcedOperationIds = new Set<string>();

export const markDepositAnnouncedByToast = (operationId: string): void => {
  announcedOperationIds.add(operationId);
};

export const isDepositAnnouncedByToast = (operationId: string): boolean =>
  announcedOperationIds.has(operationId);

/** Test helper: forgets every announced deposit. */
export const clearDepositToastAnnouncements = (): void => {
  announcedOperationIds.clear();
};
