import React from 'react';
import { act, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import CardScreenshotDeterrent from './CardScreenshotDeterrent';
import PreventScreenshot from '../../../../../core/PreventScreenshot';
import { strings } from '../../../../../../locales/i18n';

interface FocusRecord {
  isFocused: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}

const mockFocusContext = React.createContext<FocusRecord | null>(null);

const renderDeterrent = (component: React.ReactElement) => {
  const record: FocusRecord = { isFocused: true };
  const FocusProvider = ({ children }: React.PropsWithChildren) => (
    <mockFocusContext.Provider value={record}>
      {children}
    </mockFocusContext.Provider>
  );
  const changeFocus = (isFocused: boolean) => {
    act(() => {
      if (record.isFocused === isFocused) {
        return;
      }
      record.isFocused = isFocused;
      if (isFocused) {
        record.onFocus?.();
      } else {
        record.onBlur?.();
      }
    });
  };
  return {
    ...render(component, { wrapper: FocusProvider }),
    blur: () => changeFocus(false),
    focus: () => changeFocus(true),
  };
};

jest.mock('../../../../../core/PreventScreenshot', () => ({
  forbid: jest.fn(async () => undefined),
  allow: jest.fn(async () => undefined),
}));

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      const record = ReactActual.useContext(mockFocusContext);
      if (!record) {
        throw new Error('Render the deterrent with renderDeterrent');
      }
      ReactActual.useEffect(() => {
        let cleanup: void | (() => void);
        const start = () => {
          cleanup = effect();
        };
        const stop = () => {
          if (typeof cleanup === 'function') {
            cleanup();
          }
          cleanup = undefined;
        };
        record.onFocus = start;
        record.onBlur = stop;
        if (record.isFocused) {
          start();
        }
        return () => {
          stop();
          record.onFocus = undefined;
          record.onBlur = undefined;
        };
      }, [effect, record]);
    },
  };
});

const mockEnableScreenshotWarning = jest.fn();
let capturedWarningCallback: (() => void) | null = null;

jest.mock('../../../../hooks/useScreenshotDeterrent', () =>
  jest.fn((callback: () => void) => {
    capturedWarningCallback = callback;
    return [mockEnableScreenshotWarning];
  }),
);

const flushCaptureOperations = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const deferred = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((resolver) => {
    resolve = resolver;
  });
  return { promise, resolve };
};

describe('CardScreenshotDeterrent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedWarningCallback = null;
    jest.mocked(PreventScreenshot.forbid).mockResolvedValue(undefined);
    jest.mocked(PreventScreenshot.allow).mockResolvedValue(undefined);
  });

  describe('rendering', () => {
    it('renders without crashing when disabled', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled={false} />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(false);
    });

    it('renders without crashing when enabled', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(true);
    });
  });

  describe('screenshot warning', () => {
    it('enables screenshot warning when enabled prop is true', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(true);
    });

    it('disables screenshot warning when enabled prop is false', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled={false} />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(false);
    });

    it('shows native alert with card-specific message when screenshot is detected', () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      renderDeterrent(<CardScreenshotDeterrent enabled />);

      expect(capturedWarningCallback).not.toBeNull();
      capturedWarningCallback?.();

      expect(alertSpy).toHaveBeenCalledWith(
        strings('screenshot_deterrent.title'),
        strings('screenshot_deterrent.card_description'),
        [
          {
            text: strings('reveal_credential.got_it'),
            onPress: expect.any(Function),
          },
        ],
        { cancelable: false },
      );

      alertSpy.mockRestore();
    });

    it('prevents multiple alerts from showing simultaneously', () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      renderDeterrent(<CardScreenshotDeterrent enabled />);

      capturedWarningCallback?.();
      capturedWarningCallback?.();

      expect(alertSpy).toHaveBeenCalledTimes(1);

      alertSpy.mockRestore();
    });

    it('allows new alert after previous one is dismissed', () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      renderDeterrent(<CardScreenshotDeterrent enabled />);

      capturedWarningCallback?.();
      expect(alertSpy).toHaveBeenCalledTimes(1);

      const alertButtons = alertSpy.mock.calls[0][2] as {
        onPress?: () => void;
      }[];
      const gotItButton = alertButtons?.[0];
      gotItButton?.onPress?.();

      capturedWarningCallback?.();
      expect(alertSpy).toHaveBeenCalledTimes(2);

      alertSpy.mockRestore();
    });
  });

  describe('screenshot prevention', () => {
    it('forbids capture immediately when the focused view is enabled', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled />);

      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(1);
    });

    it('does not forbid capture when disabled', () => {
      renderDeterrent(<CardScreenshotDeterrent enabled={false} />);

      expect(PreventScreenshot.forbid).not.toHaveBeenCalled();
    });

    it('releases the same mount key after the focused view exits', async () => {
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);
    });

    it('does not release capture on exit when the view was disabled', async () => {
      const view = renderDeterrent(<CardScreenshotDeterrent enabled={false} />);

      view.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
    });

    it('releases only after the in-flight forbid settles', async () => {
      const gate = deferred();
      jest.mocked(PreventScreenshot.forbid).mockReturnValue(gate.promise);
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.unmount();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      await act(async () => {
        gate.resolve();
      });
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);
    });

    it('skips a queued release when capture is enabled again', async () => {
      const gate = deferred();
      jest.mocked(PreventScreenshot.forbid).mockReturnValue(gate.promise);
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.rerender(<CardScreenshotDeterrent enabled={false} />);
      view.rerender(<CardScreenshotDeterrent enabled />);

      await act(async () => {
        gate.resolve();
      });
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(captureKey);
      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(2);
    });

    it('keeps the capture key when the enabled view blurs', async () => {
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      view.blur();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
    });

    it('releases the later key while the first mount stays blurred', async () => {
      const cardHome = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      cardHome.blur();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      const modal = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const modalKey = jest.mocked(PreventScreenshot.forbid).mock.calls[1][0];
      expect(modalKey).not.toBe(cardHomeKey);

      modal.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(modalKey);
      expect(PreventScreenshot.allow).not.toHaveBeenCalledWith(cardHomeKey);

      cardHome.focus();

      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
    });

    it('reapplies the same key when the view regains focus', async () => {
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      view.blur();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      view.focus();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(2);
    });

    it('releases the mount key when enabled becomes false', async () => {
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.rerender(<CardScreenshotDeterrent enabled={false} />);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);

      view.blur();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
    });

    it('applies a new forbid while an allow is still in flight', async () => {
      const allowGate = deferred();
      jest.mocked(PreventScreenshot.allow).mockReturnValue(allowGate.promise);
      const view = renderDeterrent(<CardScreenshotDeterrent enabled />);
      await flushCaptureOperations();
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.rerender(<CardScreenshotDeterrent enabled={false} />);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);

      view.rerender(<CardScreenshotDeterrent enabled />);

      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(2);
      const forbidCalls = jest.mocked(PreventScreenshot.forbid).mock;
      const allowCalls = jest.mocked(PreventScreenshot.allow).mock;
      expect(forbidCalls.invocationCallOrder[1]).toBeGreaterThan(
        allowCalls.invocationCallOrder[0],
      );

      await act(async () => {
        allowGate.resolve();
      });
      await flushCaptureOperations();

      const lastForbid =
        forbidCalls.invocationCallOrder[
          forbidCalls.invocationCallOrder.length - 1
        ];
      const lastAllow =
        allowCalls.invocationCallOrder[
          allowCalls.invocationCallOrder.length - 1
        ];
      expect(lastForbid).toBeGreaterThan(lastAllow);
      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(captureKey);
    });

    it('refocuses only Card Home and releases each overlapping key separately', async () => {
      const cardHome = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const pinSheet = renderDeterrent(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];
      const pinSheetKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[1][0];

      expect(cardHomeKey).not.toBe(pinSheetKey);

      cardHome.blur();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      cardHome.focus();

      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(3);
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);

      pinSheet.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(pinSheetKey);
      expect(PreventScreenshot.allow).not.toHaveBeenCalledWith(cardHomeKey);

      cardHome.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(2);
      expect(PreventScreenshot.allow).toHaveBeenLastCalledWith(cardHomeKey);
    });
  });

  describe('prop changes', () => {
    it('updates screenshot warning when enabled prop changes', () => {
      const { rerender } = renderDeterrent(
        <CardScreenshotDeterrent enabled={false} />,
      );
      expect(mockEnableScreenshotWarning).toHaveBeenLastCalledWith(false);

      rerender(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenLastCalledWith(true);
    });
  });
});
