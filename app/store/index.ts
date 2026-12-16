import { AnyAction } from 'redux';
import { configureStore } from '@reduxjs/toolkit';
import { persistStore, persistReducer, Persistor } from 'redux-persist';
import createSagaMiddleware, { SagaMiddleware } from 'redux-saga';
import { rootSaga } from './sagas';
import rootReducer, { RootState } from '../reducers';
import ReadOnlyNetworkStore from '../util/test/network-store';
import { hasTestOverrides } from '../util/test/utils';
import { trace, endTrace, TraceName, TraceOperation } from '../util/trace';
import thunk from 'redux-thunk';
import persistConfig from './persistConfig';
import getUIStartupSpan from '../core/Performance/UIStartup';
import {
  markStartup,
  timeStartupStep,
} from '../core/Performance/startupStageSpans';
import ReduxService, { ReduxStore } from '../core/redux';
import { onPersistedDataLoaded } from '../actions/user';
import { setBasicFunctionality } from '../actions/settings';
import Logger from '../util/Logger';
import devToolsEnhancer from 'redux-devtools-expo-dev-plugin';
import {
  clearAttribution,
  expireAttributionIfStale,
} from '../core/redux/slices/attribution';
import { markPreUnlockMilestone } from '../util/startup/preUnlockStartupTelemetry';

// TODO: Improve type safety by using real Action types instead of `AnyAction`
const pReducer = persistReducer<RootState, AnyAction>(
  persistConfig,
  rootReducer,
);

// eslint-disable-next-line import-x/no-mutable-exports
let store: ReduxStore, persistor: Persistor, runSaga: SagaMiddleware['run'];
/* istanbul ignore next -- store initialization; runs at module load with heavy deps (sagas, persistence, tracing) */
const createStoreAndPersistor = async () => {
  markStartup('storeInitStart');
  trace({
    name: TraceName.StoreInit,
    parentContext: getUIStartupSpan(),
    parentTraceName: TraceName.UIStartup,
    op: TraceOperation.StoreInit,
  });
  // Obtain the initial state from ReadOnlyNetworkStore for E2E tests.
  const initialState = hasTestOverrides
    ? await ReadOnlyNetworkStore.getState()
    : undefined;

  const sagaMiddleware = createSagaMiddleware();

  // Create the store and apply middlewares. In E2E tests, an optional initialState
  // from fixtures can be provided to preload the store; otherwise, it remains undefined.

  const middlewares = [sagaMiddleware, thunk];

  const stopConfigureStore = timeStartupStep(
    'store_initialization',
    'startup.store.configure_ms',
  );
  store = configureStore({
    reducer: pReducer,
    middleware: middlewares,
    preloadedState: initialState,
    devTools: false,
    enhancers: (getDefaultEnhancers) =>
      process.env.METAMASK_ENVIRONMENT === 'dev'
        ? getDefaultEnhancers.concat(devToolsEnhancer())
        : getDefaultEnhancers,
  });
  stopConfigureStore();
  // Set the store in the Redux class
  ReduxService.store = store;

  const stopRootSaga = timeStartupStep(
    'store_initialization',
    'startup.store.root_saga_ms',
  );
  sagaMiddleware.run(rootSaga);
  stopRootSaga();

  runSaga = sagaMiddleware.run.bind(sagaMiddleware);

  /**
   * Initialize services after persist is completed
   */
  const onPersistComplete = () => {
    markStartup('persistComplete');
    endTrace({ name: TraceName.StoreInit });
    markPreUnlockMilestone('M1');
    // Signal that persisted data has been loaded
    store.dispatch(onPersistedDataLoaded());

    const currentState = store.getState();

    // This sets the basic functionality value from the persisted state when the app is restarted
    store.dispatch(
      setBasicFunctionality(currentState.settings.basicFunctionalityEnabled),
    );

    // Clear attribution when marketing consent has not been explicitly granted.
    // The opt-out saga handles future consent toggles, but persisted attribution
    // can rehydrate while security.dataCollectionForMarketing is false or null.
    if (currentState.security.dataCollectionForMarketing !== true) {
      store.dispatch(clearAttribution());
    } else {
      store.dispatch(expireAttributionIfStale());
    }
  };

  markStartup('persistStart');
  persistor = persistStore(store, null, onPersistComplete);
};

/* istanbul ignore next -- app bootstrap IIFE; E2E polling tested in e2eCommandPolling.test.ts */
(async () => {
  try {
    await createStoreAndPersistor();
    if (hasTestOverrides) {
      // Delay to give the store time to hydrate before first poll
      setTimeout(async () => {
        try {
          const { startE2ECommandPolling } = await import(
            '../util/test/e2eCommandPolling'
          );
          await startE2ECommandPolling();
        } catch (err) {
          Logger.error(err as Error, 'Error starting E2E command polling');
        }
      }, 5000);
    }
  } catch (error) {
    Logger.error(error as Error, 'Error creating store and persistor');
  }
})();

export { store, persistor, runSaga };
