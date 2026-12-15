import React, { createRef } from 'react';
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import {
  BottomSheetDialog,
  type BottomSheetDialogRef,
} from '@metamask/design-system-react-native';

const mockWithTiming = jest.fn(
  (
    toValue: unknown,
    _config?: unknown,
    callback?: (finished?: boolean) => void,
  ) => {
    callback?.(true);
    return toValue;
  },
);

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  return {
    ...Reanimated,
    __esModule: true,
    default: Reanimated.default,
    withTiming: (
      toValue: unknown,
      config?: unknown,
      callback?: (finished?: boolean) => void,
    ) => mockWithTiming(toValue, config, callback),
  };
});

// The dialog schedules onOpen through queueMicrotask. Call it inline so the
// assertion does not depend on which microtasks the shard has already flushed.
jest.mock('react-native-worklets', () => {
  const actual = jest.requireActual('react-native-worklets');
  return {
    ...actual,
    scheduleOnRN: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) => {
      fn(...args);
    },
  };
});

async function flushOpenCallback() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('design-system BottomSheetDialog open animation', () => {
  const timingCallbacks: ((finished?: boolean) => void)[] = [];

  beforeEach(() => {
    timingCallbacks.length = 0;
    mockWithTiming.mockImplementation(
      (
        toValue: unknown,
        _config?: unknown,
        callback?: (finished?: boolean) => void,
      ) => {
        if (callback) {
          timingCallbacks.push(callback);
        }
        return toValue;
      },
    );
  });

  it('calls onOpen after the open animation completes', async () => {
    const onOpen = jest.fn();
    const afterOpen = jest.fn();
    const ref = createRef<BottomSheetDialogRef>();
    render(
      <BottomSheetDialog ref={ref} onOpen={onOpen}>
        <Text>Open child</Text>
      </BottomSheetDialog>,
    );

    timingCallbacks.length = 0;
    act(() => {
      ref.current?.onOpenDialog(afterOpen);
    });

    expect(timingCallbacks).toHaveLength(1);
    act(() => {
      timingCallbacks[0]?.(true);
    });
    await flushOpenCallback();

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(afterOpen).toHaveBeenCalledTimes(1);
  });

  it('does not call onOpen when the open animation is cancelled', async () => {
    const onOpen = jest.fn();
    const afterOpen = jest.fn();
    const ref = createRef<BottomSheetDialogRef>();
    render(
      <BottomSheetDialog ref={ref} onOpen={onOpen}>
        <Text>Open child</Text>
      </BottomSheetDialog>,
    );

    timingCallbacks.length = 0;
    act(() => {
      ref.current?.onOpenDialog(afterOpen);
    });

    act(() => {
      timingCallbacks[0]?.(false);
    });
    await flushOpenCallback();

    expect(onOpen).not.toHaveBeenCalled();
    expect(afterOpen).not.toHaveBeenCalled();
  });

  it('calls onClose when the sheet closes and does not open again', async () => {
    const onOpen = jest.fn();
    const onClose = jest.fn();
    const afterOpen = jest.fn();
    const ref = createRef<BottomSheetDialogRef>();
    render(
      <BottomSheetDialog ref={ref} onOpen={onOpen} onClose={onClose}>
        <Text>Open child</Text>
      </BottomSheetDialog>,
    );

    timingCallbacks.length = 0;
    act(() => {
      ref.current?.onOpenDialog(afterOpen);
    });
    const openCallback = timingCallbacks[0];
    expect(openCallback).toEqual(expect.any(Function));

    act(() => {
      openCallback?.(true);
    });
    await flushOpenCallback();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(afterOpen).toHaveBeenCalledTimes(1);

    timingCallbacks.length = 0;
    act(() => {
      ref.current?.onCloseDialog();
    });
    act(() => {
      timingCallbacks[0]?.(true);
    });
    await flushOpenCallback();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(afterOpen).toHaveBeenCalledTimes(1);
  });
});
