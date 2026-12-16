import React, { type PropsWithChildren } from 'react';
import { configureStore, type ConfigureStoreOptions } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import type { Reducer } from 'redux';

export function createReduxTestWrapper<State>(
  reducer: Reducer<State>,
  preloadedState?: ConfigureStoreOptions<State>['preloadedState'],
): {
  store: ReturnType<typeof configureStore<State>>;
  wrapper: React.ComponentType<PropsWithChildren>;
} {
  const store = configureStore({ reducer, preloadedState });

  return {
    store,
    wrapper({ children }) {
      return <Provider store={store}>{children}</Provider>;
    },
  };
}
