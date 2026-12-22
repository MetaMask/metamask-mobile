import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, ViewProps } from 'react-native';

/**
 * Jest mock for `@rive-app/react-native` (Nitro runtime). Components render as
 * plain Views; hooks return stable, inspectable jest.fn()s. Test helpers are
 * prefixed with `__` — see `docs/readme/animations.md` (Testing).
 */

export enum Fit {
  Fill,
  Contain,
  Cover,
  FitWidth,
  FitHeight,
  None,
  ScaleDown,
  Layout,
}

export enum Alignment {
  TopLeft = 'topLeft',
  TopCenter = 'topCenter',
  TopRight = 'topRight',
  CenterLeft = 'centerLeft',
  Center = 'center',
  CenterRight = 'centerRight',
  BottomLeft = 'bottomLeft',
  BottomCenter = 'bottomCenter',
  BottomRight = 'bottomRight',
}

export enum RiveErrorType {
  Unknown = 0,
  FileNotFound = 1,
  MalformedFile = 2,
  IncorrectArtboardName = 3,
  IncorrectStateMachineName = 4,
  ViewModelInstanceNotFound = 6,
  IncorrectStateMachineInputName = 8,
}

export interface RiveError {
  message: string;
  type: RiveErrorType;
}

/** Shared so tests can assert `triggerInput` across RiveView remounts. */
export const __mockRiveTriggerInput = jest.fn();

/** `trigger()` calls on any `instance.triggerProperty(path)` handle. */
export const mockRiveTriggerPropertyFire = jest.fn();

/** `set` calls on any `instance.imageProperty(path)` handle. */
export const __mockRiveImagePropertySet = jest.fn();

interface RiveViewMethodsMock {
  play: jest.Mock;
  pause: jest.Mock;
  playIfNeeded: jest.Mock;
  awaitViewReady: jest.Mock;
  reset: jest.Mock;
  bindViewModelInstance: jest.Mock;
  setBooleanInputValue: jest.Mock;
  triggerInput: jest.Mock;
}

const createRiveViewMethods = (): RiveViewMethodsMock => ({
  play: jest.fn().mockResolvedValue(undefined),
  pause: jest.fn().mockResolvedValue(undefined),
  playIfNeeded: jest.fn(),
  awaitViewReady: jest.fn().mockResolvedValue(undefined),
  reset: jest.fn().mockResolvedValue(undefined),
  bindViewModelInstance: jest.fn(),
  setBooleanInputValue: jest.fn(),
  triggerInput: __mockRiveTriggerInput,
});

let lastRiveViewMethods: RiveViewMethodsMock | undefined;
const propertySetters = new Map<string, jest.Mock>();
const propertyValues = new Map<string, unknown>();
const propertyListeners = new Map<string, Set<(value: unknown) => void>>();
const triggerCallbacks = new Map<string, Set<() => void>>();
const unavailableProperties = new Set<string>();

const useRiveViewMethods: RiveViewMethodsMock[] = [];

/** View methods handed out by `useRive`, in the order the hooks first ran. */
export const getUseRiveViewMethods = (): RiveViewMethodsMock[] =>
  useRiveViewMethods;

export const __getLastRiveViewMethods = (): RiveViewMethodsMock | undefined =>
  lastRiveViewMethods;

export const __getRivePropertySetter = (path: string): jest.Mock => {
  let setter = propertySetters.get(path);
  if (!setter) {
    setter = jest.fn();
    propertySetters.set(path, setter);
  }
  return setter;
};

const createMockViewModelProperty = (path: string) => ({
  set: __getRivePropertySetter(path),
  addListener: (listener: (value: unknown) => void) => {
    let listeners = propertyListeners.get(path);
    if (!listeners) {
      listeners = new Set();
      propertyListeners.set(path, listeners);
    }
    listeners.add(listener);
    return () => listeners?.delete(listener);
  },
  removeListeners: () => propertyListeners.delete(path),
});

export const __setRivePropertyAvailability = (
  path: string,
  available: boolean,
): void => {
  if (available) {
    unavailableProperties.delete(path);
  } else {
    unavailableProperties.add(path);
  }
};

export const __setRivePropertyValue = <T,>(path: string, value: T): void => {
  propertyValues.set(path, value);
  propertyListeners.get(path)?.forEach((listener) => listener(value));
};

export const __fireRiveTrigger = (path: string): void => {
  triggerCallbacks.get(path)?.forEach((cb) => cb());
};

let lastRiveViewOnError: ((error: RiveError) => void) | undefined;
let riveFileError: Error | null = null;
const useRiveFileCalls: unknown[] = [];

/** Fires the `onError` passed to the most recently rendered `RiveView`. */
export const __fireRiveViewError = (error: RiveError): void => {
  lastRiveViewOnError?.(error);
};

export const __setRiveFileError = (error: Error | null): void => {
  riveFileError = error;
};

export const __getUseRiveFileCalls = (): unknown[] => useRiveFileCalls;

export const __resetRiveMocks = (): void => {
  __mockRiveTriggerInput.mockClear();
  __mockRiveImagePropertySet.mockClear();
  mockRiveTriggerPropertyFire.mockClear();
  lastRiveViewMethods = undefined;
  lastRiveViewOnError = undefined;
  riveFileError = null;
  useRiveFileCalls.length = 0;
  useRiveViewMethods.length = 0;
  propertySetters.clear();
  propertyValues.clear();
  propertyListeners.clear();
  triggerCallbacks.clear();
  unavailableProperties.clear();
};

const DEFAULT_TEST_ID = 'mock-rive-animation';

interface MockRiveViewProps extends ViewProps {
  testID?: string;
  file?: unknown;
  artboardName?: string;
  stateMachineName?: string;
  autoPlay?: boolean;
  fit?: Fit;
  alignment?: Alignment;
  layoutScaleFactor?: number;
  dataBind?: unknown;
  onError?: (error: RiveError) => void;
  hybridRef?: { f: (ref: unknown) => void };
}

export const RiveView = ({
  testID = DEFAULT_TEST_ID,
  hybridRef,
  onError,
  file,
  artboardName,
  stateMachineName,
  autoPlay,
  fit,
  alignment,
  layoutScaleFactor,
  dataBind,
  ...viewProps
}: MockRiveViewProps) => {
  const methods = useMemo(() => createRiveViewMethods(), []);
  lastRiveViewMethods = methods;
  lastRiveViewOnError = onError;

  useEffect(() => {
    hybridRef?.f(methods);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [methods]);

  return <View testID={testID} {...viewProps} />;
};

const MOCK_RIVE_FILE = { __mockRiveFile: true };

const MOCK_VIEW_MODEL_INSTANCE = {
  __mockViewModelInstance: true,
  imageProperty: () => ({ set: __mockRiveImagePropertySet }),
  triggerProperty: (): { trigger: jest.Mock } => ({
    trigger: mockRiveTriggerPropertyFire,
  }),
  numberProperty: (path: string) =>
    unavailableProperties.has(path)
      ? undefined
      : createMockViewModelProperty(path),
  booleanProperty: (path: string) =>
    unavailableProperties.has(path)
      ? undefined
      : createMockViewModelProperty(path),
};

const MOCK_RIVE_IMAGE = { byteSize: 1 };
export const RiveImages = {
  loadFromURLAsync: jest.fn(() => Promise.resolve(MOCK_RIVE_IMAGE)),
  loadFromResourceAsync: jest.fn(() => Promise.resolve(MOCK_RIVE_IMAGE)),
  loadFromBytesAsync: jest.fn(() => Promise.resolve(MOCK_RIVE_IMAGE)),
};

export const useRiveFile = (input?: unknown, _options?: unknown) => {
  useRiveFileCalls.push(input);
  if (input == null) {
    return {
      riveFile: null,
      isLoading: false,
      error: new Error('No Rive file input provided.'),
    };
  }
  if (riveFileError) {
    return {
      riveFile: null,
      isLoading: false,
      error: riveFileError,
    };
  }
  return {
    riveFile: MOCK_RIVE_FILE,
    isLoading: false,
    error: null,
  };
};

export const useRive = () => {
  const methods = useMemo(() => {
    const created = createRiveViewMethods();
    useRiveViewMethods.push(created);
    return created;
  }, []);
  // Stable ref object across renders, mirroring the real useRive's useRef —
  // call sites listing riveRef in deps must not tear down effects each render.
  const riveRef = useRef(methods);
  const setHybridRef = useMemo(() => ({ f: jest.fn() }), []);
  return {
    riveRef,
    riveViewRef: methods,
    setHybridRef,
  };
};

export const useViewModelInstance = (_source?: unknown, _params?: unknown) => ({
  instance: MOCK_VIEW_MODEL_INSTANCE,
  isLoading: false,
  error: null,
});

const usePropertyMock = <T,>(path: string) => {
  const [value, setValue] = useState<T | undefined>(
    () => propertyValues.get(path) as T | undefined,
  );

  useEffect(() => {
    let listeners = propertyListeners.get(path);
    if (!listeners) {
      listeners = new Set();
      propertyListeners.set(path, listeners);
    }

    const listener = (nextValue: unknown) => {
      setValue(nextValue as T);
    };
    listeners.add(listener);

    return () => {
      listeners?.delete(listener);
    };
  }, [path]);

  return {
    value,
    setValue: __getRivePropertySetter(path),
    error: null,
  };
};

export const useRiveString = (path: string, _instance?: unknown) =>
  usePropertyMock<string>(path);
export const useRiveNumber = (path: string, _instance?: unknown) =>
  usePropertyMock<number>(path);
export const useRiveBoolean = (path: string, _instance?: unknown) =>
  usePropertyMock<boolean>(path);

export const useRiveTrigger = (
  path: string,
  _instance?: unknown,
  params?: { onTrigger?: () => void },
) => {
  const onTrigger = params?.onTrigger;
  useEffect(() => {
    if (!onTrigger) return undefined;
    let callbacks = triggerCallbacks.get(path);
    if (!callbacks) {
      callbacks = new Set();
      triggerCallbacks.set(path, callbacks);
    }
    callbacks.add(onTrigger);
    return () => {
      callbacks?.delete(onTrigger);
    };
  }, [path, onTrigger]);

  return { trigger: jest.fn(), error: null };
};
