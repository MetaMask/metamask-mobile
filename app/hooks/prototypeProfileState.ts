import { useSyncExternalStore } from 'react';

/**
 * TMCU-1969 prototype: shared mock profile state.
 *
 * Keeps the social-profile toggle in sync between AccountsMenu and
 * AccountSelector without Redux or a backend.
 */
export const MOCK_PROFILE = {
  name: 'Foxy Tomato',
  handle: '@foxy_tomato',
};

interface BooleanStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => boolean;
  set: (value: boolean) => void;
}

const createBooleanStore = (initialValue = false): BooleanStore => {
  let state = initialValue;
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): boolean => state,
    set: (value: boolean): void => {
      if (state === value) return;
      state = value;
      listeners.forEach((listener) => listener());
    },
  };
};

const hasProfileStore = createBooleanStore(false);
const orangeMemberStore = createBooleanStore(false);

/** Prototype toggle: updates the module-level boolean and notifies subscribers. */
export const setPrototypeHasProfile = (value: boolean): void => {
  hasProfileStore.set(value);
};

/**
 * Shared `hasProfile` prototype state.
 * Returns `[hasProfile, setHasProfile]`, mirroring `useState` ergonomics.
 */
export const usePrototypeProfileToggle = (): [
  boolean,
  (value: boolean) => void,
] => {
  const snapshot = useSyncExternalStore(
    hasProfileStore.subscribe,
    hasProfileStore.getSnapshot,
    hasProfileStore.getSnapshot,
  );
  return [snapshot, setPrototypeHasProfile];
};

/** Prototype toggle: flips the MetaMask Orange membership state in AccountsMenu. */
export const setPrototypeOrangeMember = (value: boolean): void => {
  orangeMemberStore.set(value);
};

/**
 * Shared `isOrangeMember` prototype state.
 * Returns `[isOrangeMember, setIsOrangeMember]`.
 */
export const usePrototypeOrangeMemberToggle = (): [
  boolean,
  (value: boolean) => void,
] => {
  const snapshot = useSyncExternalStore(
    orangeMemberStore.subscribe,
    orangeMemberStore.getSnapshot,
    orangeMemberStore.getSnapshot,
  );
  return [snapshot, setPrototypeOrangeMember];
};

/**
 * TMCU-1969 prototype: flag to reopen the account selector when returning
 * to the Accounts Menu from Manage Accounts.
 */
let shouldReopenAccountSelector = false;

export const setReopenAccountSelector = (value: boolean): void => {
  shouldReopenAccountSelector = value;
};

export const getReopenAccountSelector = (): boolean =>
  shouldReopenAccountSelector;
