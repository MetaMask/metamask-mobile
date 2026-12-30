type Listener = () => void;

let isOnPhoneCall = false;
const listeners = new Set<Listener>();

/**
 * Whether the device currently has an active phone or VoIP call.
 *
 * Fed by the native call observers (CallKit `CXCallObserver` on iOS,
 * `AudioManager` mode on Android), which need no runtime permission.
 */
export const getIsOnPhoneCall = (): boolean => isOnPhoneCall;

export const setIsOnPhoneCall = (value: boolean): void => {
  if (isOnPhoneCall === value) {
    return;
  }
  isOnPhoneCall = value;
  listeners.forEach((listener) => listener());
};

export const subscribeToPhoneCallState = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

if (__DEV__) {
  // Lets designers and QA preview the banner on a simulator, which cannot place calls.
  (
    globalThis as typeof globalThis & {
      simulatePhoneCall?: (value: boolean) => void;
    }
  ).simulatePhoneCall = setIsOnPhoneCall;
}
