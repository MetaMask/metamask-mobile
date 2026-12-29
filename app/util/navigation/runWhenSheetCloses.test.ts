import { runWhenSheetCloses } from './runWhenSheetCloses';

describe('runWhenSheetCloses', () => {
  it('keeps the follow-up pending until the sheet close callback runs', () => {
    const afterClose = jest.fn();
    let closeCallback: (() => void) | undefined;
    const closeSheet = (callback?: () => void) => {
      closeCallback = callback;
    };

    runWhenSheetCloses(closeSheet, afterClose);

    expect(afterClose).not.toHaveBeenCalled();
    closeCallback?.();
    expect(afterClose).toHaveBeenCalledTimes(1);
  });

  it('runs the follow-up once when the close callback runs once', () => {
    const afterClose = jest.fn();
    const closeSheet = (callback?: () => void) => {
      callback?.();
    };

    runWhenSheetCloses(closeSheet, afterClose);

    expect(afterClose).toHaveBeenCalledTimes(1);
  });

  it('runs the follow-up immediately when no sheet can close', () => {
    const afterClose = jest.fn();

    runWhenSheetCloses(undefined, afterClose);

    expect(afterClose).toHaveBeenCalledTimes(1);
  });

  it('does not run the follow-up when the close callback never runs', () => {
    const afterClose = jest.fn();
    const closeSheet = jest.fn();

    runWhenSheetCloses(closeSheet, afterClose);

    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(afterClose).not.toHaveBeenCalled();
  });
});
