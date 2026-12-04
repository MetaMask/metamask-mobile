// Third party dependencies
import React, { createRef, useRef, useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

// External dependencies.
import Text from '../../../../Texts/Text';

// Internal dependencies
import BottomSheetDialog from './BottomSheetDialog';
import { BottomSheetDialogRef } from './BottomSheetDialog.types';
import { Platform } from 'react-native';
import { getBottomSheetBottomPadding } from './BottomSheetDialog.styles';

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

jest.mock('react-native', () => {
  const actualRN = jest.requireActual('react-native');
  return {
    ...actualRN,
    Platform: {
      ...actualRN.Platform,
      OS: 'ios',
    },
  };
});

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: jest.fn(),
    }),
  };
});

describe('BottomSheetDialog', () => {
  describe('bottom safe-area padding', () => {
    it('keeps Android actions above an overlaid navigation bar when the inset is zero', () => {
      expect(getBottomSheetBottomPadding('android', 0)).toBe(48);
    });

    it('uses a larger Android inset when one is reported', () => {
      expect(getBottomSheetBottomPadding('android', 40)).toBe(56);
    });

    it('uses the reported inset without extra spacing on iOS', () => {
      expect(getBottomSheetBottomPadding('ios', 34)).toBe(34);
    });
  });

  it('should render correctly', () => {
    const wrapper = render(<BottomSheetDialog />);
    expect(wrapper.toJSON()).toBeDefined();
  });
  it('should render the component with children', () => {
    const { getByText } = render(
      <BottomSheetDialog>
        <Text>Test Child</Text>
      </BottomSheetDialog>,
    );
    expect(getByText('Test Child')).toBeOnTheScreen();
  });
  it('should call onOpen when onOpenDialog ref is called', async () => {
    const onOpenMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onOpenDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onOpen={onOpenMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);

    await waitFor(() => {
      expect(onOpenMock).toHaveBeenCalled();
    });
  });

  it('should call onClose when onCloseDialog ref is called', async () => {
    Platform.OS = 'ios';

    const onCloseMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onCloseDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onClose={onCloseMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);

    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalled();
    });
  });
  it('calls onClose only once when onCloseDialog is invoked twice rapidly', async () => {
    const onCloseMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onCloseDialog();
          ref.current?.onCloseDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onClose={onCloseMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);
    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalledTimes(1);
    });
  });

  it('allows closing again after re-opening', async () => {
    const onCloseMock = jest.fn();
    const onOpenMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onCloseDialog();
          ref.current?.onOpenDialog();
          ref.current?.onCloseDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onClose={onCloseMock} onOpen={onOpenMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);
    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalledTimes(2);
    });
  });
  it('calls onClose only once when onCloseDialog is invoked twice rapidly', async () => {
    const onCloseMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onCloseDialog();
          ref.current?.onCloseDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onClose={onCloseMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);
    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalledTimes(1);
    });
  });

  it('allows closing again after re-opening', async () => {
    const onCloseMock = jest.fn();
    const onOpenMock = jest.fn();
    const TestComponent = () => {
      const ref = useRef<BottomSheetDialogRef>(null);

      useEffect(() => {
        if (ref.current) {
          ref.current?.onCloseDialog();
          ref.current?.onOpenDialog();
          ref.current?.onCloseDialog();
        }
      }, []);

      return (
        <BottomSheetDialog ref={ref} onClose={onCloseMock} onOpen={onOpenMock}>
          <Text>Test Child</Text>
        </BottomSheetDialog>
      );
    };

    render(<TestComponent />);
    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalledTimes(2);
    });
  });
  describe('open animation', () => {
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

    afterEach(() => {
      mockWithTiming.mockImplementation(
        (
          toValue: unknown,
          _config?: unknown,
          callback?: (finished?: boolean) => void,
        ) => {
          callback?.(true);
          return toValue;
        },
      );
    });

    it('calls onOpen after the open animation completes', () => {
      const onOpen = jest.fn();
      const ref = createRef<BottomSheetDialogRef>();
      render(
        <BottomSheetDialog ref={ref} onOpen={onOpen}>
          <Text>Open child</Text>
        </BottomSheetDialog>,
      );

      timingCallbacks.length = 0;
      act(() => {
        ref.current?.onOpenDialog();
      });

      expect(timingCallbacks).toHaveLength(1);
      act(() => {
        timingCallbacks[0]?.(true);
      });
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('does not call onOpen when close cancels the open animation', () => {
      const onOpen = jest.fn();
      const onClose = jest.fn();
      const ref = createRef<BottomSheetDialogRef>();
      render(
        <BottomSheetDialog ref={ref} onOpen={onOpen} onClose={onClose}>
          <Text>Open child</Text>
        </BottomSheetDialog>,
      );

      timingCallbacks.length = 0;
      act(() => {
        ref.current?.onOpenDialog();
      });
      const openCallback = timingCallbacks[0];
      expect(openCallback).toEqual(expect.any(Function));

      act(() => {
        openCallback?.(false);
      });
      expect(onOpen).not.toHaveBeenCalled();

      timingCallbacks.length = 0;
      act(() => {
        ref.current?.onCloseDialog();
      });
      act(() => {
        timingCallbacks[0]?.(true);
      });

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onOpen).not.toHaveBeenCalled();
    });
  });

  describe('swipe gesture', () => {
    it('renders its children inside the GestureDetector', () => {
      const { getByText } = render(
        <BottomSheetDialog>
          <Text>Gesture Child</Text>
        </BottomSheetDialog>,
      );
      expect(getByText('Gesture Child')).toBeOnTheScreen();
    });
  });
});
