export interface EnterTransitionEvent {
  data?: {
    closing?: boolean;
  };
}

export interface EnterTransitionNavigation {
  isFocused: () => boolean;
  addListener: (
    event: 'focus' | 'blur' | 'transitionEnd' | 'transitionStart',
    listener: (event: EnterTransitionEvent) => void,
  ) => () => void;
}

/**
 * Registers hardware-back handling after the screen's enter transition and
 * removes it synchronously on blur or cleanup.
 *
 * An opening `transitionStart` means the enter animation is running, so the
 * listener waits for the matching `transitionEnd`. When focus does not start
 * an enter animation, the next frame registers the listener. That covers a
 * screen that is already visible and a navigator that never emits transitions.
 * If that frame wins and an opening `transitionStart` arrives afterwards, the
 * listener comes off immediately and goes back on at `transitionEnd`.
 *
 * @param navigation - Screen navigation, when it can report focus and transitions.
 * @param register - Adds the hardware-back listener and returns its subscription.
 * @returns Stops listening and removes a registered handler.
 */
export function bindHardwareBackAfterEnter(
  navigation: EnterTransitionNavigation | undefined,
  register: () => { remove: () => void } | void,
): () => void {
  let registered = false;
  let waitingForEnter = false;
  let openingTransitionStarted = false;
  let subscription: { remove: () => void } | undefined;
  let removeTransitionEnd: (() => void) | undefined;
  let removeTransitionStart: (() => void) | undefined;
  let enterFrame: number | undefined;

  const removeRegisteredListener = () => {
    subscription?.remove();
    subscription = undefined;
    registered = false;
  };

  const cancelPendingEnter = () => {
    waitingForEnter = false;
    openingTransitionStarted = false;
    removeTransitionEnd?.();
    removeTransitionEnd = undefined;
    removeTransitionStart?.();
    removeTransitionStart = undefined;
    if (enterFrame !== undefined) {
      cancelAnimationFrame(enterFrame);
      enterFrame = undefined;
    }
  };

  const registerListener = () => {
    if (registered) {
      return;
    }
    if (navigation && !navigation.isFocused()) {
      return;
    }

    const nextSubscription = register();
    if (nextSubscription) {
      subscription = nextSubscription;
    }
    registered = true;
  };

  const finishEnter = () => {
    if (navigation && !navigation.isFocused()) {
      return;
    }

    waitingForEnter = false;
    openingTransitionStarted = false;
    removeTransitionEnd?.();
    removeTransitionEnd = undefined;
    removeTransitionStart?.();
    removeTransitionStart = undefined;
    if (enterFrame !== undefined) {
      cancelAnimationFrame(enterFrame);
      enterFrame = undefined;
    }
    registerListener();
  };

  const armEnter = () => {
    cancelPendingEnter();
    removeRegisteredListener();
    waitingForEnter = true;
    openingTransitionStarted = false;

    if (!navigation) {
      finishEnter();
      return;
    }

    removeTransitionStart = navigation.addListener(
      'transitionStart',
      (event) => {
        if (event.data?.closing) {
          return;
        }
        openingTransitionStarted = true;
        if (enterFrame !== undefined) {
          cancelAnimationFrame(enterFrame);
          enterFrame = undefined;
        }
        // The fallback frame already attached the listener. The enter
        // animation is running now, so hardware back waits for transitionEnd.
        if (registered) {
          removeRegisteredListener();
          waitingForEnter = true;
        }
      },
    );

    removeTransitionEnd = navigation.addListener('transitionEnd', (event) => {
      if (event.data?.closing || !waitingForEnter) {
        return;
      }
      finishEnter();
    });

    enterFrame = requestAnimationFrame(() => {
      enterFrame = undefined;
      if (!waitingForEnter || openingTransitionStarted) {
        return;
      }
      if (navigation && !navigation.isFocused()) {
        return;
      }
      registerListener();
      // Keep the transition listeners so a late opening transitionStart can
      // take the fallback listener back off until transitionEnd.
      waitingForEnter = false;
    });
  };

  let removeFocus: (() => void) | undefined;
  let removeBlur: (() => void) | undefined;

  if (navigation) {
    removeFocus = navigation.addListener('focus', () => {
      armEnter();
    });
    removeBlur = navigation.addListener('blur', () => {
      cancelPendingEnter();
      removeRegisteredListener();
    });
    if (navigation.isFocused()) {
      armEnter();
    }
  } else {
    armEnter();
  }

  return () => {
    removeFocus?.();
    removeBlur?.();
    cancelPendingEnter();
    removeRegisteredListener();
  };
}
