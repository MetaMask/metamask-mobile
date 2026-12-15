import React from 'react';
import { Platform, View } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';

import ToasterOverlay from './ToasterOverlay';
import {
  TOAST_OVERLAY_ANIMATION_BUFFER_MS,
  TOAST_OVERLAY_AUTO_DISMISS_MS,
  TOASTER_FULL_WINDOW_OVERLAY_TEST_ID,
  TOASTER_TOAST_TEST_ID,
} from './ToasterOverlay.constants';

interface ToasterRef {
  showToast: (options: {
    title?: string;
    hasNoTimeout?: boolean;
    onClose?: () => void;
  }) => void;
  closeToast: () => void;
}

const mockShowToast = jest.fn();
const mockCloseToast = jest.fn();
const mockOverlayTestId = 'toaster-full-window-overlay';
let latestToasterRef: { current: ToasterRef | null } | null = null;

jest.mock('react-native-screens', () => {
  const { View: MockView } = jest.requireActual<{
    View: typeof View;
  }>('react-native');

  return {
    FullWindowOverlay: ({
      children,
      unstable_accessibilityContainerViewIsModal,
    }: {
      children: React.ReactNode;
      unstable_accessibilityContainerViewIsModal?: boolean;
    }) => (
      <MockView
        testID={mockOverlayTestId}
        accessibilityViewIsModal={unstable_accessibilityContainerViewIsModal}
      >
        {children}
      </MockView>
    ),
  };
});

jest.mock('@metamask/design-system-react-native', () => {
  const ReactMock = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<{
    View: typeof View;
  }>('react-native');

  // Mirrors real Toaster: replace the imperative handle object every render.
  const MockToaster = ReactMock.forwardRef<ToasterRef, { testID?: string }>(
    ({ testID }, ref) => {
      const [, setRenderCount] = ReactMock.useState(0);
      const innerRef = ReactMock.useRef<ToasterRef | null>(null);

      innerRef.current = {
        showToast: (...args) => {
          mockShowToast(...args);
          // Simulate Toaster state update → independent re-render.
          setRenderCount((count) => count + 1);
        },
        closeToast: (...args) => {
          mockCloseToast(...args);
          setRenderCount((count) => count + 1);
        },
      };

      ReactMock.useImperativeHandle(ref, () => innerRef.current as ToasterRef);
      ReactMock.useLayoutEffect(() => {
        if (ref && typeof ref !== 'function') {
          latestToasterRef = ref;
        } else if (typeof ref === 'function') {
          latestToasterRef = {
            get current() {
              return innerRef.current;
            },
          };
        }
      });

      return <MockView testID={testID} />;
    },
  );
  MockToaster.displayName = 'MockToaster';

  return {
    Toaster: MockToaster,
  };
});

describe('ToasterOverlay', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    latestToasterRef = null;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'ios',
    });
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => originalPlatform,
    });
  });

  it('does not mount FullWindowOverlay while idle on iOS', () => {
    const { queryByTestId, getByTestId } = render(<ToasterOverlay />);

    expect(getByTestId(TOASTER_TOAST_TEST_ID)).toBeOnTheScreen();
    expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
  });

  it('mounts FullWindowOverlay when showToast is called on iOS', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'Copied' });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });
    expect(getByTestId(TOASTER_TOAST_TEST_ID)).toBeOnTheScreen();
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Copied' }),
    );
  });

  it('sets accessibilityViewIsModal to false on the overlay', async () => {
    const { getByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'Copied' });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    expect(
      getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID).props
        .accessibilityViewIsModal,
    ).toBe(false);
  });

  it('unmounts FullWindowOverlay after auto-dismiss timeout', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'Copied' });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_AUTO_DISMISS_MS);
    });

    await waitFor(() => {
      expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
    });
  });

  it('unmounts FullWindowOverlay after closeToast exit buffer', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({
        title: 'Pinned',
        hasNoTimeout: true,
      });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    act(() => {
      latestToasterRef?.current?.closeToast();
    });

    expect(mockCloseToast).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_ANIMATION_BUFFER_MS);
    });

    await waitFor(() => {
      expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
    });
  });

  it('unmounts FullWindowOverlay when Toaster close control invokes onClose', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({
        title: 'Pinned',
        hasNoTimeout: true,
      });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    const shownOptions = mockShowToast.mock.calls.at(-1)?.[0] as {
      onClose?: () => void;
    };
    expect(shownOptions.onClose).toEqual(expect.any(Function));

    // Simulate Toaster close button: internal dismiss + options.onClose.
    act(() => {
      shownOptions.onClose?.();
    });

    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_ANIMATION_BUFFER_MS);
    });

    await waitFor(() => {
      expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
    });
  });

  it('preserves caller onClose when wrapping Toaster close control', async () => {
    const userOnClose = jest.fn();
    render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({
        title: 'Pinned',
        hasNoTimeout: true,
        onClose: userOnClose,
      });
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
    });

    const shownOptions = mockShowToast.mock.calls.at(-1)?.[0] as {
      onClose?: () => void;
    };

    act(() => {
      shownOptions.onClose?.();
    });

    expect(userOnClose).toHaveBeenCalledTimes(1);
  });

  it('keeps overlay scheduling after Toaster re-renders a fresh handle', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({
        title: 'Pinned',
        hasNoTimeout: true,
      });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    // First showToast already forced a Toaster re-render (fresh handle).
    // closeToast must still schedule overlay hide through the re-applied wrap.
    act(() => {
      latestToasterRef?.current?.closeToast();
    });

    expect(mockCloseToast).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_ANIMATION_BUFFER_MS);
    });

    await waitFor(() => {
      expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
    });
  });

  it('cancels teardown timer when a second toast arrives while overlay is active', async () => {
    const { getByTestId, queryByTestId } = render(<ToasterOverlay />);

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'First' });
    });

    await waitFor(() => {
      expect(
        getByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
      ).toBeOnTheScreen();
    });

    // Advance partway through the auto-dismiss window then show a second toast.
    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_AUTO_DISMISS_MS - 500);
    });

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'Second' });
    });

    // The teardown timer was reset — overlay must still be visible after the
    // original deadline passes.
    act(() => {
      jest.advanceTimersByTime(600);
    });

    expect(
      queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID),
    ).toBeOnTheScreen();

    // Overlay finally hides after the new deadline.
    act(() => {
      jest.advanceTimersByTime(TOAST_OVERLAY_AUTO_DISMISS_MS);
    });

    await waitFor(() => {
      expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
    });
  });

  it('does not mount FullWindowOverlay on Android', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'android',
    });

    const { queryByTestId, getByTestId } = render(<ToasterOverlay />);

    expect(getByTestId(TOASTER_TOAST_TEST_ID)).toBeOnTheScreen();
    expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
  });

  it('passes showToast through to Toaster directly on Android without overlay', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'android',
    });

    const { queryByTestId, getByTestId } = render(<ToasterOverlay />);

    expect(getByTestId(TOASTER_TOAST_TEST_ID)).toBeOnTheScreen();

    act(() => {
      latestToasterRef?.current?.showToast({ title: 'Android toast' });
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Android toast' }),
      );
    });

    // No overlay should ever appear on Android.
    expect(queryByTestId(TOASTER_FULL_WINDOW_OVERLAY_TEST_ID)).toBeNull();
  });
});
