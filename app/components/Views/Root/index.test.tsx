import React from 'react';
import Root from './';
import { act, render, waitFor } from '@testing-library/react-native';
import { configureStore } from '@reduxjs/toolkit';
import type { Store } from 'redux';
import createSagaMiddleware, { type Task } from 'redux-saga';
import { createDeferredPromise } from '@metamask/utils';
import { View as MockView } from 'react-native';
import { onNavigationReady } from '../../../actions/navigation';
import { onPersistedDataLoaded } from '../../../actions/user';
import Authentication from '../../../core/Authentication';
import SecureKeychain from '../../../core/SecureKeychain';
import EntryScriptWeb3 from '../../../core/EntryScriptWeb3';
import EngineService from '../../../core/EngineService';
import NavigationService from '../../../core/NavigationService';
import { resetStartupStageSpansForTesting } from '../../../core/Performance/startupStageSpans';
import rootReducer, { type RootState } from '../../../reducers';
import { selectAppServicesReady } from '../../../reducers/user/selectors';
import { startAppServices } from '../../../store/sagas';
import { _resetAnimationStateForTesting } from '../../UI/FoxLoader/FoxLoader';
import { FoxLoaderSelectorsIDs } from '../../UI/FoxLoader/FoxLoader.testIds';

jest.mock('../../../core/SecureKeychain', () => ({
  ...jest.requireActual('../../../core/SecureKeychain').default,
  init: jest.fn(),
}));

jest.mock('../../../core/EntryScriptWeb3', () => ({
  init: jest.fn(),
}));

jest.mock('../../../core/OAuthService/OAuthLoginHandlers', () => ({
  createLoginHandler: jest.fn(),
}));

jest.mock('expo-sensors', () => ({
  Accelerometer: {
    setUpdateInterval: jest.fn(),
    addListener: jest.fn(),
    removeAllListeners: jest.fn(),
  },
}));

const MOCK_APP_TEST_ID = 'mock-app';
jest.mock('../../Nav/App', () => ({
  __esModule: true,
  default: (): React.JSX.Element => <MockView testID={MOCK_APP_TEST_ID} />,
}));

jest.mock('../../../core/EngineService', () => ({ start: jest.fn() }));
jest.mock('../../../core/DeeplinkManager/DeeplinkManager', () => ({
  start: jest.fn(),
}));
jest.mock('../../../core/AppStateEventListener', () => ({
  AppStateEventProcessor: { start: jest.fn() },
}));
jest.mock('../../../util/generateSkipOnboardingState', () => ({
  applyVaultInitialization: jest.fn(),
}));
jest.mock('../SocialLeaderboard/terms/socialTermsAcceptance', () => ({
  hydrateSocialTermsAcceptance: jest.fn(),
}));
jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));

let mockStartupStore: Store<RootState>;
// Each render uses its own Redux store with persistence already bootstrapped.
jest.mock('../../../store', () => {
  const { legacy_createStore: createStore } =
    jest.requireActual<typeof import('redux')>('redux');
  return {
    get store(): Store<RootState> {
      return mockStartupStore;
    },
    persistor: createStore(() => ({ bootstrapped: true })),
  };
});

let mockIsTestEnvironment = true;
jest.mock('../../../util/test/utils', () => ({
  ...jest.requireActual('../../../util/test/utils'),
  get isTestEnvironment(): boolean {
    return mockIsTestEnvironment;
  },
}));

const mockLighterSignerModuleLoaded = jest.fn();
jest.mock('../../UI/Perps/Lighter/LighterSignerWebView', () => {
  mockLighterSignerModuleLoaded();
  return { LighterSignerWebView: () => null };
});

describe('Root', () => {
  let saga: ReturnType<typeof createSagaMiddleware>;

  beforeEach(() => {
    saga = createSagaMiddleware();
    mockStartupStore = configureStore({
      reducer: rootReducer,
      middleware: [saga],
    });
    mockIsTestEnvironment = true;
  });

  it('should initialize SecureKeychain', async () => {
    render(<Root foxCode="" />);

    await waitFor(() => {
      expect(SecureKeychain.init).toHaveBeenCalled();
      expect(EntryScriptWeb3.init).toHaveBeenCalled();
    });
  });

  it('waits for the store before mounting navigation in test mode', () => {
    const { queryByTestId } = render(<Root foxCode="" />);

    expect(queryByTestId(FoxLoaderSelectorsIDs.CONTAINER)).toBeNull();
  });

  describe('startup readiness', () => {
    let startup: Task;
    let engineStartup: ReturnType<typeof createDeferredPromise<void>>;
    let navigationReadyAtEngineStart: boolean;
    const startEngine = jest.mocked(EngineService.start);

    beforeEach(() => {
      jest.useFakeTimers();
      mockIsTestEnvironment = false;
      NavigationService.resetForTesting();
      engineStartup = createDeferredPromise<void>();
      navigationReadyAtEngineStart = false;
      startEngine.mockImplementationOnce(() => {
        navigationReadyAtEngineStart = NavigationService.navigation.isReady();
        return engineStartup.promise;
      });
      jest
        .spyOn(Authentication, 'tryBiometricUnlock')
        .mockResolvedValue(undefined);
      startup = saga.run(startAppServices);
      mockStartupStore.dispatch(onPersistedDataLoaded());
    });

    afterEach(() => {
      startup.cancel();
      startEngine.mockReset();
      jest.restoreAllMocks();
      NavigationService.resetForTesting();
      resetStartupStageSpansForTesting();
      _resetAnimationStateForTesting();
      jest.useRealTimers();
    });

    it('readies navigation before starting services', () => {
      const dispatch = jest.spyOn(mockStartupStore, 'dispatch');
      expect(startEngine).not.toHaveBeenCalled();

      const { getByTestId, queryByTestId } = render(<Root foxCode="test" />);

      expect(NavigationService.navigation.isReady()).toBe(true);
      expect(dispatch).toHaveBeenCalledWith(onNavigationReady());
      expect(startEngine).toHaveBeenCalledTimes(1);
      expect(navigationReadyAtEngineStart).toBe(true);
      expect(selectAppServicesReady(mockStartupStore.getState())).toBe(false);
      expect(getByTestId(FoxLoaderSelectorsIDs.CONTAINER)).toBeOnTheScreen();
      expect(
        queryByTestId(MOCK_APP_TEST_ID, { includeHiddenElements: true }),
      ).toBeNull();
    });

    it('mounts App when services become ready', async () => {
      const { getByTestId } = render(<Root foxCode="test" />);

      await act(async () => engineStartup.resolve());

      expect(selectAppServicesReady(mockStartupStore.getState())).toBe(true);
      expect(getByTestId(MOCK_APP_TEST_ID)).toBeOnTheScreen();
    });
  });

  it('does not load the embedded Lighter signer when MM_PERPS_LIGHTER_PROVIDER_ENABLED is unset', () => {
    render(<Root foxCode="" />);

    expect(mockLighterSignerModuleLoaded).not.toHaveBeenCalled();
  });
});
