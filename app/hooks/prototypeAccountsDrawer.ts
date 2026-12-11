import { useSyncExternalStore } from 'react';

/**
 * TMCU-1969 prototype: open state for the X-style accounts drawer that sits
 * behind the Home tabs layer.
 */
let isOpen = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => isOpen;

const setOpen = (value: boolean) => {
  if (isOpen === value) return;
  isOpen = value;
  listeners.forEach((listener) => listener());
};

export const openAccountsDrawer = () => setOpen(true);
export const closeAccountsDrawer = () => setOpen(false);

export const useAccountsDrawerOpen = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
