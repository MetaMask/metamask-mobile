import { useSyncExternalStore } from 'react';

/**
 * TMCU-1969 prototype: open state for the X-style accounts drawer that sits
 * behind the Home tabs layer.
 */
let isOpen = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
};

const getSnapshot = (): boolean => isOpen;

const setOpen = (value: boolean): void => {
  if (isOpen === value) return;
  isOpen = value;
  listeners.forEach((listener) => listener());
};

export const openAccountsDrawer = (): void => setOpen(true);
export const closeAccountsDrawer = (): void => setOpen(false);

export const useAccountsDrawerOpen = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
