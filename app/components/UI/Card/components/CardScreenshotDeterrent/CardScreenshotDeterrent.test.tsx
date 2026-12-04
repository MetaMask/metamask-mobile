import React from 'react';
import { act, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import CardScreenshotDeterrent from './CardScreenshotDeterrent';
import PreventScreenshot from '../../../../../core/PreventScreenshot';
import { strings } from '../../../../../../locales/i18n';

interface TransitionEndEvent {
  data?: { closing?: boolean };
}

interface DeterrentMount {
  isFocused: boolean;
  runFocusEffect: () => void | (() => void);
  focusCleanup?: () => void;
  listeners: Map<string, Set<(event: TransitionEndEvent) => void>>;
  navigation: {
    addListener: (
      event: string,
      callback: (event: TransitionEndEvent) => void,
    ) => () => void;
    isFocused: () => boolean;
  };
}

const createDeterrentMount = (): DeterrentMount => {
  const mount: DeterrentMount = {
    isFocused: true,
    runFocusEffect: () => undefined,
    listeners: new Map(),
    navigation: {
      addListener: (event, callback) => {
        const listeners = mount.listeners.get(event) ?? new Set();
        listeners.add(callback);
        mount.listeners.set(event, listeners);
        return () => {
          listeners.delete(callback);
        };
      },
      isFocused: () => mount.isFocused,
    },
  };
  return mount;
};

const mockDeterrentHarness = {
  mounts: [] as DeterrentMount[],
  currentMount: null as DeterrentMount | null,
  renderingMount: null as DeterrentMount | null,
  reset() {
    this.mounts = [];
    this.currentMount = null;
    this.renderingMount = null;
  },
  claimMount(): DeterrentMount {
    if (this.renderingMount) {
      this.currentMount = this.renderingMount;
      return this.renderingMount;
    }

    const mount = createDeterrentMount();
    this.mounts.push(mount);
    this.renderingMount = mount;
    this.currentMount = mount;
    queueMicrotask(() => {
      if (this.renderingMount === mount) {
        this.renderingMount = null;
      }
    });
    return mount;
  },
  blur(index = 0) {
    const mount = this.mounts[index];
    if (!mount) {
      return;
    }
    mount.focusCleanup?.();
    mount.focusCleanup = undefined;
    mount.isFocused = false;
  },
  focus(index = 0) {
    const mount = this.mounts[index];
    if (!mount || mount.isFocused) {
      return;
    }
    mount.isFocused = true;
    const cleanup = mount.runFocusEffect();
    mount.focusCleanup = typeof cleanup === 'function' ? cleanup : undefined;
  },
  close(index = 0, closing = true) {
    const mount = this.mounts[index];
    mount?.listeners.get('transitionEnd')?.forEach((listener) => {
      listener({ data: { closing } });
    });
  },
};

jest.mock('../../../../../core/PreventScreenshot', () => ({
  forbid: jest.fn(() => Promise.resolve()),
  allow: jest.fn(() => Promise.resolve()),
}));

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    useNavigation: () => {
      const mountRef = ReactActual.useRef<DeterrentMount | null>(null);
      if (mountRef.current === null) {
        mountRef.current = mockDeterrentHarness.claimMount();
      }
      return mountRef.current.navigation;
    },
    useFocusEffect: (effect: () => void | (() => void)) => {
      const mountRef = ReactActual.useRef<DeterrentMount | null>(null);
      if (mountRef.current === null) {
        mountRef.current = mockDeterrentHarness.claimMount();
      }
      const mount = mountRef.current;
      const effectRef = ReactActual.useRef(effect);
      effectRef.current = effect;
      ReactActual.useEffect(() => {
        mount.runFocusEffect = () => effectRef.current();
        if (mount.isFocused) {
          const cleanup = mount.runFocusEffect();
          mount.focusCleanup =
            typeof cleanup === 'function' ? cleanup : undefined;
        }
        return () => {
          mount.focusCleanup?.();
          mount.focusCleanup = undefined;
        };
      }, [effect, mount]);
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
    mockDeterrentHarness.reset();
    capturedWarningCallback = null;
    jest.mocked(PreventScreenshot.forbid).mockResolvedValue(undefined);
    jest.mocked(PreventScreenshot.allow).mockResolvedValue(undefined);
  });

  describe('rendering', () => {
    it('renders without crashing when disabled', () => {
      render(<CardScreenshotDeterrent enabled={false} />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(false);
    });

    it('renders without crashing when enabled', () => {
      render(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(true);
    });
  });

  describe('screenshot warning', () => {
    it('enables screenshot warning when enabled prop is true', () => {
      render(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(true);
    });

    it('disables screenshot warning when enabled prop is false', () => {
      render(<CardScreenshotDeterrent enabled={false} />);
      expect(mockEnableScreenshotWarning).toHaveBeenCalledWith(false);
    });

    it('shows native alert with card-specific message when screenshot is detected', () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      render(<CardScreenshotDeterrent enabled />);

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
      render(<CardScreenshotDeterrent enabled />);

      capturedWarningCallback?.();
      capturedWarningCallback?.();

      expect(alertSpy).toHaveBeenCalledTimes(1);

      alertSpy.mockRestore();
    });

    it('allows new alert after previous one is dismissed', () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      render(<CardScreenshotDeterrent enabled />);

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
      render(<CardScreenshotDeterrent enabled />);

      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(1);
    });

    it('does not forbid capture when disabled', () => {
      render(<CardScreenshotDeterrent enabled={false} />);

      expect(PreventScreenshot.forbid).not.toHaveBeenCalled();
    });

    it('releases the same mount key after the focused view exits', async () => {
      const view = render(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);
    });

    it('does not release capture on exit when the view was disabled', async () => {
      const view = render(<CardScreenshotDeterrent enabled={false} />);

      view.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
    });

    it('releases only after the in-flight forbid settles', async () => {
      const gate = deferred();
      jest.mocked(PreventScreenshot.forbid).mockReturnValue(gate.promise);
      const view = render(<CardScreenshotDeterrent enabled />);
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

    it('drops a stale release when focus returns before that release starts', async () => {
      const gate = deferred();
      jest.mocked(PreventScreenshot.forbid).mockReturnValue(gate.promise);
      const view = render(<CardScreenshotDeterrent enabled />);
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

    it('keeps Card Home protected when a same-stack push covers it', async () => {
      render(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      mockDeterrentHarness.blur(0);
      mockDeterrentHarness.close(0, true);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
    });

    it('keeps Card Home protected when a transparent modal blurs it', async () => {
      render(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      mockDeterrentHarness.blur(0);
      mockDeterrentHarness.close(0, true);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      const modal = render(<CardScreenshotDeterrent enabled />);
      const modalKey = jest.mocked(PreventScreenshot.forbid).mock.calls[1][0];
      expect(modalKey).not.toBe(cardHomeKey);

      modal.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(modalKey);
      expect(PreventScreenshot.allow).not.toHaveBeenCalledWith(cardHomeKey);

      mockDeterrentHarness.focus(0);

      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
    });

    it('keeps the key through an iOS back gesture and reapplies it on return', async () => {
      render(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      mockDeterrentHarness.close(0, true);
      mockDeterrentHarness.blur(0);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      mockDeterrentHarness.focus(0);

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
      expect(PreventScreenshot.forbid).toHaveBeenCalledTimes(2);
    });

    it('releases the mount key when enabled becomes false', async () => {
      const view = render(<CardScreenshotDeterrent enabled />);
      const captureKey = jest.mocked(PreventScreenshot.forbid).mock.calls[0][0];

      view.rerender(<CardScreenshotDeterrent enabled={false} />);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(captureKey);

      mockDeterrentHarness.blur(0);
      mockDeterrentHarness.close(0, true);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
    });

    it('keeps protection when a sheet without a deterrent blurs Card Home', async () => {
      render(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];

      mockDeterrentHarness.blur(0);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();
      expect(PreventScreenshot.forbid).toHaveBeenLastCalledWith(cardHomeKey);
    });

    it('applies a new forbid while an allow is still in flight', async () => {
      const allowGate = deferred();
      jest.mocked(PreventScreenshot.allow).mockReturnValue(allowGate.promise);
      const view = render(<CardScreenshotDeterrent enabled />);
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

    it('keeps the other mount protected when deterrents overlap', async () => {
      const cardHome = render(<CardScreenshotDeterrent enabled />);
      const pinSheet = render(<CardScreenshotDeterrent enabled />);
      const cardHomeKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[0][0];
      const pinSheetKey = jest.mocked(PreventScreenshot.forbid).mock
        .calls[1][0];

      expect(cardHomeKey).not.toBe(pinSheetKey);

      mockDeterrentHarness.blur(0);
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).not.toHaveBeenCalled();

      pinSheet.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(1);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(pinSheetKey);
      expect(PreventScreenshot.allow).not.toHaveBeenCalledWith(cardHomeKey);

      cardHome.unmount();
      await flushCaptureOperations();

      expect(PreventScreenshot.allow).toHaveBeenCalledTimes(2);
      expect(PreventScreenshot.allow).toHaveBeenCalledWith(cardHomeKey);
    });
  });

  describe('prop changes', () => {
    it('updates screenshot warning when enabled prop changes', () => {
      const { rerender } = render(<CardScreenshotDeterrent enabled={false} />);
      expect(mockEnableScreenshotWarning).toHaveBeenLastCalledWith(false);

      rerender(<CardScreenshotDeterrent enabled />);
      expect(mockEnableScreenshotWarning).toHaveBeenLastCalledWith(true);
    });
  });
});
