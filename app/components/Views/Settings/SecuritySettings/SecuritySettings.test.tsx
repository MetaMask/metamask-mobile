import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { ScrollView, View, type HostInstance } from 'react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';

import SecuritySettings from './SecuritySettings';
import { backgroundState } from '../../../../util/test/initial-root-state';
import { AUTO_LOCK_SECTION } from './Sections/AutoLock/constants';
import {
  CLEAR_BROWSER_HISTORY_SECTION,
  CLEAR_PRIVACY_SECTION,
  DELETE_METRICS_BUTTON,
  META_METRICS_DATA_MARKETING_SECTION,
  META_METRICS_SECTION,
  SDK_SECTION,
  SECURITY_SETTINGS_DELETE_WALLET_BUTTON,
} from './SecuritySettings.constants';
import { SecurityPrivacyViewSelectorsIDs } from './SecurityPrivacyView.testIds';
import SECURITY_ALERTS_TOGGLE_TEST_ID from './constants';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../../util/test/accountsControllerTestUtils';
import { strings } from '../../../../../locales/i18n';
import ReduxService from '../../../../core/redux/ReduxService';
import { ReduxStore } from '../../../../core/redux/types';
import { AuthConnection } from '@metamask/seedless-onboarding-controller';
import { BASIC_FUNCTIONALITY_SWITCH_TEST_ID } from '../../../UI/BasicFunctionality/BasicFunctionality.constants';
const initialState = {
  privacy: { approvedHosts: {} },
  browser: { history: [] },
  settings: { lockTime: 1000, basicFunctionalityEnabled: true },
  user: { passwordSet: true },
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
      UserStorageController: {
        isBackupAndSyncEnabled: false,
      },
    },
  },
  security: {
    allowLoginWithRememberMe: true,
  },
};

const mockSetOptions = jest.fn();
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockTransitionEndListeners = new Set<
  (event: { data?: { closing?: boolean } }) => void
>();
let mockNavigationIsFocused = true;

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  const navigation = {
    navigate: (...args: unknown[]) => mockNavigate(...args),
    setOptions: (...args: unknown[]) => mockSetOptions(...args),
    goBack: () => mockGoBack(),
    isFocused: () => mockNavigationIsFocused,
    addListener: (
      event: string,
      listener: (event: { data?: { closing?: boolean } }) => void,
    ) => {
      if (event !== 'transitionEnd') {
        return () => undefined;
      }
      mockTransitionEndListeners.add(listener);
      return () => {
        mockTransitionEndListeners.delete(listener);
      };
    },
  };
  return {
    ...actualReactNavigation,
    useNavigation: () => navigation,
    useFocusEffect: jest.fn((callback: () => void) => callback()),
    useIsFocused: () => mockNavigationIsFocused,
  };
});

jest.mock('@react-native-cookies/cookies', () => ({
  clearAll: jest.fn(),
  getAll: jest.fn().mockResolvedValue({}),
}));

let mockUseParamsValues: {
  scrollToSection?: 'metametrics' | 'data-collection';
} = {
  scrollToSection: undefined,
};

jest.mock('../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../util/navigation/navUtils'),
  useParams: jest.fn(() => mockUseParamsValues),
}));

// DeviceSecurityToggle uses useAuthCapabilities; mock so it renders the toggle instead of null
jest.mock('../../../../core/Authentication/hooks/useAuthCapabilities', () => ({
  __esModule: true,
  default: () => ({
    isLoading: false,
    capabilities: {
      isBiometricsAvailable: true,
      passcodeAvailable: true,
      authLabel: 'Face ID',
      osAuthEnabled: false,
      allowLoginWithRememberMe: false,
      authType: 'biometrics',
      deviceAuthRequiresSettings: false,
    },
  }),
}));

const completeOpeningTransition = () => {
  act(() => {
    mockTransitionEndListeners.forEach((listener) => {
      listener({ data: { closing: false } });
    });
  });
};

describe('SecuritySettings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGoBack.mockClear();
    mockTransitionEndListeners.clear();
    mockNavigationIsFocused = true;
    mockUseParamsValues = {
      scrollToSection: undefined,
    };

    jest
      .spyOn(ScrollView.prototype, 'getNativeScrollRef')
      .mockReturnValue({} as HostInstance);

    jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
      dispatch: jest.fn(),
      getState: () => ({
        user: { existingUser: false },
        security: { allowLoginWithRememberMe: true },
        settings: { lockTime: 1000 },
      }),
      subscribe: jest.fn(),
      replaceReducer: jest.fn(),
      [Symbol.observable]: jest.fn(),
    } as unknown as ReduxStore);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
  it('renders correctly', () => {
    const { getByText } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    expect(getByText(strings('app_settings.security_title'))).toBeOnTheScreen();
  });

  it('renders the metametrics sections when scrollToSection param is set', () => {
    mockUseParamsValues = {
      scrollToSection: 'data-collection',
    };
    const { getByTestId } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    expect(getByTestId(META_METRICS_SECTION)).toBeOnTheScreen();
    expect(getByTestId(META_METRICS_DATA_MARKETING_SECTION)).toBeOnTheScreen();
  });

  it.each(['metametrics', 'data-collection'] as const)(
    'scrolls to the %s section when scrollToSection param is set',
    async (scrollToSection) => {
      const measuredSectionTop = 42;
      const measureLayoutSpy = jest
        .spyOn(View.prototype, 'measureLayout')
        .mockImplementationOnce((_node, onSuccess) =>
          onSuccess(0, measuredSectionTop, 0, 0),
        );
      const scrollToSpy = jest.spyOn(ScrollView.prototype, 'scrollTo');

      mockUseParamsValues = { scrollToSection };
      renderWithProvider(<SecuritySettings />, { state: initialState });
      expect(scrollToSpy).not.toHaveBeenCalled();

      completeOpeningTransition();

      await waitFor(() =>
        expect(scrollToSpy).toHaveBeenCalledWith({
          y: measuredSectionTop,
          animated: true,
        }),
      );

      measureLayoutSpy.mockRestore();
      scrollToSpy.mockRestore();
    },
  );

  it('does not measure when the native scroll ref is unavailable', async () => {
    jest
      .spyOn(ScrollView.prototype, 'getNativeScrollRef')
      .mockReturnValue(null);
    const measureLayoutSpy = jest.spyOn(View.prototype, 'measureLayout');

    mockUseParamsValues = { scrollToSection: 'metametrics' };
    renderWithProvider(<SecuritySettings />, { state: initialState });
    expect(mockTransitionEndListeners.size).toBeGreaterThan(0);

    completeOpeningTransition();
    expect(measureLayoutSpy).not.toHaveBeenCalled();

    measureLayoutSpy.mockRestore();
  });

  it('does not scroll when the section layout cannot be measured', async () => {
    const measureLayoutSpy = jest
      .spyOn(View.prototype, 'measureLayout')
      .mockImplementationOnce((_node, _onSuccess, onFail) => onFail?.());
    const scrollToSpy = jest.spyOn(ScrollView.prototype, 'scrollTo');

    mockUseParamsValues = { scrollToSection: 'metametrics' };
    renderWithProvider(<SecuritySettings />, { state: initialState });
    completeOpeningTransition();

    await waitFor(() => expect(measureLayoutSpy).toHaveBeenCalled());
    expect(scrollToSpy).not.toHaveBeenCalled();

    measureLayoutSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it('retries a failed deep-link measure from the target section layout', () => {
    let attempts = 0;
    const measureLayoutSpy = jest
      .spyOn(View.prototype, 'measureLayout')
      .mockImplementation((_node, onSuccess, onFail) => {
        attempts += 1;
        if (attempts === 1) {
          onFail?.();
          return;
        }
        onSuccess(0, 42, 0, 0);
      });
    const scrollToSpy = jest.spyOn(ScrollView.prototype, 'scrollTo');

    mockUseParamsValues = { scrollToSection: 'metametrics' };
    const { getByTestId } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    fireEvent(
      getByTestId(SecurityPrivacyViewSelectorsIDs.SECURITY_SETTINGS_SCROLL),
      'layout',
      {
        nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 100 } },
      },
    );
    completeOpeningTransition();
    expect(scrollToSpy).not.toHaveBeenCalled();

    fireEvent(
      getByTestId(SecurityPrivacyViewSelectorsIDs.SECURITY_SETTINGS_SCROLL),
      'layout',
      {
        nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 100 } },
      },
    );
    expect(scrollToSpy).not.toHaveBeenCalled();

    fireEvent(getByTestId(META_METRICS_SECTION), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 40 } },
    });

    expect(scrollToSpy).toHaveBeenCalledWith({ y: 42, animated: true });

    measureLayoutSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it('does not scroll when focus leaves before measurement completes', () => {
    let succeed:
      | ((x: number, y: number, width: number, height: number) => void)
      | undefined;
    const measureLayoutSpy = jest
      .spyOn(View.prototype, 'measureLayout')
      .mockImplementation((_node, onSuccess) => {
        succeed = onSuccess;
      });
    const scrollToSpy = jest.spyOn(ScrollView.prototype, 'scrollTo');

    mockUseParamsValues = { scrollToSection: 'metametrics' };
    const { rerender } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    completeOpeningTransition();

    mockNavigationIsFocused = false;
    rerender(<SecuritySettings />);
    succeed?.(0, 42, 0, 0);

    expect(scrollToSpy).not.toHaveBeenCalled();

    measureLayoutSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it('does not scroll when the transition is closing', () => {
    const measureLayoutSpy = jest
      .spyOn(View.prototype, 'measureLayout')
      .mockImplementation((_node, onSuccess) => {
        onSuccess(0, 42, 0, 0);
      });
    const scrollToSpy = jest.spyOn(ScrollView.prototype, 'scrollTo');

    mockUseParamsValues = { scrollToSection: 'metametrics' };
    renderWithProvider(<SecuritySettings />, { state: initialState });
    act(() => {
      mockTransitionEndListeners.forEach((listener) => {
        listener({ data: { closing: true } });
      });
    });

    expect(scrollToSpy).not.toHaveBeenCalled();

    measureLayoutSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it('renders inline header with Security and privacy title', () => {
    const { getByText } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    expect(getByText(strings('app_settings.security_title'))).toBeTruthy();
  });

  it('calls navigation.goBack when header back button is pressed', () => {
    const { getByTestId } = renderWithProvider(<SecuritySettings />, {
      state: initialState,
    });
    const header = getByTestId('header');
    const backButton = within(header).getByTestId('button-icon');
    fireEvent.press(backButton);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('renders all sections without SDK section (SDK is in account menu)', () => {
    const { getByText, getByTestId, queryByTestId } = renderWithProvider(
      <SecuritySettings />,
      {
        state: initialState,
      },
    );
    expect(getByText(strings('app_settings.protect_title'))).toBeTruthy();
    expect(
      getByTestId(SecurityPrivacyViewSelectorsIDs.CHANGE_PASSWORD_CONTAINER),
    ).toBeTruthy();
    expect(getByTestId(AUTO_LOCK_SECTION)).toBeTruthy();
    expect(
      getByTestId(SecurityPrivacyViewSelectorsIDs.DEVICE_SECURITY_TOGGLE),
    ).toBeTruthy();
    expect(queryByTestId(SDK_SECTION)).not.toBeOnTheScreen();
    expect(getByTestId(CLEAR_PRIVACY_SECTION)).toBeTruthy();
    expect(getByTestId(CLEAR_BROWSER_HISTORY_SECTION)).toBeTruthy();
    expect(getByTestId(META_METRICS_SECTION)).toBeTruthy();
    expect(getByTestId(DELETE_METRICS_BUTTON)).toBeTruthy();
    expect(getByTestId(META_METRICS_DATA_MARKETING_SECTION)).toBeTruthy();
    expect(getByTestId(SECURITY_SETTINGS_DELETE_WALLET_BUTTON)).toBeTruthy();
  });

  it('renders Blockaid settings', async () => {
    const { getByTestId, findByText } = renderWithProvider(
      <SecuritySettings />,
      {
        state: initialState,
      },
    );

    expect(await findByText('Security alerts')).toBeDefined();
    const toggle = getByTestId(SECURITY_ALERTS_TOGGLE_TEST_ID);
    expect(toggle).toBeDefined();
    expect(toggle.props.value).toBe(true);
  });

  describe('Basic Functionality switch for a consolidated social wallet', () => {
    const socialWalletState = (basicFunctionalityEnabled: boolean) => ({
      ...initialState,
      settings: {
        ...initialState.settings,
        basicFunctionalityEnabled,
        isBasicFunctionalityConsolidatedEnabled: true,
      },
      engine: {
        backgroundState: {
          ...initialState.engine.backgroundState,
          SeedlessOnboardingController: {
            authConnection: AuthConnection.Google,
          },
        },
      },
    });

    it('locks the switch while Basic Functionality is on', () => {
      const { getByTestId } = renderWithProvider(<SecuritySettings />, {
        state: socialWalletState(true),
      });

      expect(
        getByTestId(BASIC_FUNCTIONALITY_SWITCH_TEST_ID).props.disabled,
      ).toBe(true);
    });

    it('leaves the switch usable when Basic Functionality is off', () => {
      // Consolidation repairs an off social wallet, but that repair writes
      // nothing if the service call rejects and only re-runs on unlock, so
      // Settings has to stay the way back on.
      const { getByTestId } = renderWithProvider(<SecuritySettings />, {
        state: socialWalletState(false),
      });

      expect(
        getByTestId(BASIC_FUNCTIONALITY_SWITCH_TEST_ID).props.disabled,
      ).toBe(false);
    });
  });
});
