import React from 'react';
import { configureStore, type ConfigureStoreOptions } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { render, renderHook } from '@testing-library/react-native';
import type { Reducer } from 'redux';

interface ReduxOptions<State> {
  reducer: Reducer<State>;
  preloadedState?: ConfigureStoreOptions<State>['preloadedState'];
}

function createTestStore<State>({
  reducer,
  preloadedState,
}: ReduxOptions<State>) {
  return configureStore({
    reducer,
    preloadedState,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
  });
}

/**
 * Renders UI with a focused Redux store from one reducer (no app root/Engine).
 */
export function renderWithRedux<State>(
  component: React.ReactElement,
  options: ReduxOptions<State>,
) {
  const store = createTestStore(options);

  return {
    ...render(component, {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
    store,
  };
}

/**
 * Renders a hook with a focused Redux store from one reducer (no app root/Engine).
 */
export function renderHookWithRedux<Result, Props, State>(
  hook: (props: Props) => Result,
  options: ReduxOptions<State>,
) {
  const store = createTestStore(options);

  return {
    ...renderHook(hook, {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
    store,
  };
}
