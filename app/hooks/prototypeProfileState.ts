import { useCallback, useSyncExternalStore } from 'react';

/**
 * TMCU-1969 prototype: shared mock profile state.
 *
 * Keeps the social-profile toggle in sync between AccountsMenu and
 * AccountSelector without Redux or a backend.
 */
export const MOCK_PROFILE = {
  name: 'Foxy Tomato',
  handle: '@foxy_tomato',
  address: '0xDe61F3f1f519E24f9E6E4e50e6F61a22EB9C8d7E',
};

let hasProfile = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => hasProfile;

/** Prototype toggle: updates the module-level boolean and notifies subscribers. */
export const setPrototypeHasProfile = (value: boolean) => {
  if (hasProfile === value) return;
  hasProfile = value;
  listeners.forEach((listener) => listener());
};

/**
 * Shared `hasProfile` prototype state.
 * Returns `[hasProfile, setHasProfile]`, mirroring `useState` ergonomics.
 */
export const usePrototypeProfileToggle = (): [
  boolean,
  (value: boolean) => void,
] => {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const setHasProfile = useCallback((value: boolean) => {
    setPrototypeHasProfile(value);
  }, []);
  return [snapshot, setHasProfile];
};

let isOrangeMember = false;
const orangeListeners = new Set<() => void>();

const subscribeOrange = (listener: () => void) => {
  orangeListeners.add(listener);
  return () => {
    orangeListeners.delete(listener);
  };
};

const getOrangeSnapshot = () => isOrangeMember;

/** Prototype toggle: flips the MetaMask Orange membership state in AccountsMenu. */
export const setPrototypeOrangeMember = (value: boolean) => {
  if (isOrangeMember === value) return;
  isOrangeMember = value;
  orangeListeners.forEach((listener) => listener());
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
    subscribeOrange,
    getOrangeSnapshot,
    getOrangeSnapshot,
  );
  const setMember = useCallback((value: boolean) => {
    setPrototypeOrangeMember(value);
  }, []);
  return [snapshot, setMember];
};

/**
 * TMCU-1969 prototype: flag to reopen the account selector when returning
 * to the Accounts Menu from Manage Accounts.
 */
let shouldReopenAccountSelector = false;

export const setReopenAccountSelector = (value: boolean) => {
  shouldReopenAccountSelector = value;
};

export const getReopenAccountSelector = () => shouldReopenAccountSelector;
