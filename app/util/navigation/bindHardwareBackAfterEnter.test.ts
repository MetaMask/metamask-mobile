import {
  bindHardwareBackAfterEnter,
  type EnterTransitionEvent,
  type EnterTransitionNavigation,
} from './bindHardwareBackAfterEnter';

type Listener = (event: EnterTransitionEvent) => void;

function createNavigation(focused = true): EnterTransitionNavigation & {
  emit: (
    event: 'focus' | 'blur' | 'transitionEnd' | 'transitionStart',
    data?: EnterTransitionEvent['data'],
  ) => void;
  setFocused: (next: boolean) => void;
} {
  const listeners = new Map<string, Set<Listener>>();
  let isFocused = focused;

  return {
    isFocused: () => isFocused,
    setFocused: (next: boolean) => {
      isFocused = next;
    },
    addListener: (event, listener) => {
      const group = listeners.get(event) ?? new Set<Listener>();
      group.add(listener);
      listeners.set(event, group);
      return () => {
        group.delete(listener);
      };
    },
    emit: (event, data) => {
      listeners.get(event)?.forEach((listener) => {
        listener({ data });
      });
    },
  };
}

describe('bindHardwareBackAfterEnter', () => {
  const listeners: { remove: jest.Mock }[] = [];

  beforeEach(() => {
    listeners.length = 0;
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    jest
      .spyOn(global, 'cancelAnimationFrame')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const register = () => {
    const subscription = { remove: jest.fn() };
    listeners.push(subscription);
    return subscription;
  };

  it('waits for the opening transition before registering', () => {
    jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);
    const navigation = createNavigation(true);

    bindHardwareBackAfterEnter(navigation, register);
    navigation.emit('transitionStart', { closing: false });

    expect(listeners).toHaveLength(0);

    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(1);
    navigation.emit('transitionEnd', { closing: false });
    expect(listeners).toHaveLength(1);
  });

  it('registers on the next frame when no enter animation starts', () => {
    const frames: FrameRequestCallback[] = [];
    jest.mocked(global.requestAnimationFrame).mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const navigation = createNavigation(true);

    bindHardwareBackAfterEnter(navigation, register);

    expect(listeners).toHaveLength(0);
    frames[0]?.(0);
    expect(listeners).toHaveLength(1);
  });

  it('drops a pending registration when the screen blurs before the transition ends', () => {
    jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);
    const navigation = createNavigation(true);

    bindHardwareBackAfterEnter(navigation, register);
    navigation.emit('transitionStart', { closing: false });
    navigation.setFocused(false);
    navigation.emit('blur');
    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(0);
  });

  it('removes the listener synchronously on cleanup', () => {
    const navigation = createNavigation(true);
    const release = bindHardwareBackAfterEnter(navigation, register);
    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(1);
    release();

    expect(listeners[0]?.remove).toHaveBeenCalledTimes(1);
  });

  it('registers immediately when the screen has no transition navigation', () => {
    bindHardwareBackAfterEnter(undefined, register);

    expect(listeners).toHaveLength(1);
  });

  it('ignores a closing transition', () => {
    jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);
    const navigation = createNavigation(true);

    bindHardwareBackAfterEnter(navigation, register);
    navigation.emit('transitionEnd', { closing: true });

    expect(listeners).toHaveLength(0);
  });

  it('removes the fallback listener when an opening transition starts after registration', () => {
    const frames: FrameRequestCallback[] = [];
    jest.mocked(global.requestAnimationFrame).mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const navigation = createNavigation(true);

    bindHardwareBackAfterEnter(navigation, register);
    frames[0]?.(0);

    expect(listeners).toHaveLength(1);

    navigation.emit('transitionStart', { closing: false });

    expect(listeners[0]?.remove).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(1);

    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(2);
    expect(listeners[1]?.remove).not.toHaveBeenCalled();

    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(2);
  });

  it('registers after focus when the screen starts unfocused', () => {
    const frames: FrameRequestCallback[] = [];
    jest.mocked(global.requestAnimationFrame).mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const navigation = createNavigation(false);

    bindHardwareBackAfterEnter(navigation, register);
    navigation.emit('transitionEnd', { closing: false });

    expect(listeners).toHaveLength(0);

    navigation.setFocused(true);
    navigation.emit('focus');
    frames.at(-1)?.(0);

    expect(listeners).toHaveLength(1);
  });
});
