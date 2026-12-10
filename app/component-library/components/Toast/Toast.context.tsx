/* eslint-disable react/prop-types */

// Third party dependencies.
import React, { useRef, useMemo } from 'react';

// Internal dependencies.
import { ToastRef, ToastContextParams } from './Toast.types';

export const ToastContext = React.createContext<ToastContextParams>({
  toastRef: undefined,
});

export const ToastContextWrapper: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const toastRef = useRef<ToastRef | null>(null);

  const value = useMemo(() => ({ toastRef }), []);

  return (
    <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
  );
};
