/**
 * Runs work from a bottom sheet's close callback.
 * When the sheet cannot close, the work runs in this turn.
 *
 * @param closeSheet - Sheet close that invokes `afterClose` once the sheet is gone.
 * @param afterClose - Work that should follow the close.
 */
export function runWhenSheetCloses(
  closeSheet: ((afterClose?: () => void) => void) | null | undefined,
  afterClose?: () => void,
): void {
  if (closeSheet) {
    closeSheet(afterClose);
    return;
  }
  afterClose?.();
}
