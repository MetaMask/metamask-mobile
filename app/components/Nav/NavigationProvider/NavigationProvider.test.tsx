import React from 'react';
import { render } from '@testing-library/react-native';
import NavigationProvider from './NavigationProvider';
import { useDispatch } from 'react-redux';
import { View, Text } from 'react-native';
import { onNavigationReady } from '../../../actions/navigation';
import Routes from '../../../constants/navigation/Routes';
import NavigationService from '../../../core/NavigationService';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainerRef,
  NavigationState,
  ParamListBase,
} from '@react-navigation/native';
import { endTrace, trace, TraceName } from '../../../util/trace';
import { getNavIntegration } from '../../../util/sentry/utils';
import { endNavigationInitializationAppStart } from '../../../util/sentry/navigationInitializationAppStart';
import { handleDeeplinkNavigationStateChange } from '../../../core/Performance/DeeplinkPerformance';
import { handleHomepageReadyNavigationStateChange } from '../../../core/Performance/HomepageReady';
import {
  markStartup,
  noteStartupRouteChange,
} from '../../../core/Performance/startupStageSpans';
import { AppThemeKey } from '../../../util/theme/models';
import { markPreUnlockMilestone } from '../../../util/startup/preUnlockStartupTelemetry';
import {
  resetNavigationAnalyticsAttributionForTests,
  resolvePreviousScreenName,
} from '../../../util/analytics/navigationAnalyticsAttribution';

jest.mock('../../../util/trace', () => {
  const actual = jest.requireActual('../../../util/trace');
  return {
    ...actual,
    trace: jest.fn(),
    endTrace: jest.fn(),
  };
});

jest.mock('../../../util/sentry/utils', () => {
  const mockIntegration = {
    registerNavigationContainer: jest.fn(),
  };
  return {
    getNavIntegration: jest.fn(() => mockIntegration),
  };
});

jest.mock('../../../util/sentry/navigationInitializationAppStart', () => ({
  endNavigationInitializationAppStart: jest.fn(),
}));

jest.mock('../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../util/theme');
  return {
    useTheme: jest.fn(() => mockTheme),
  };
});

// Mock UIStartup to prevent second trace from being called (for testing purposes)
jest.mock('../../../core/Performance/UIStartup', () => jest.fn());

jest.mock('../../../core/NavigationService', () => ({
  navigation: jest.fn(),
  getCurrentRoute: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useDispatch: jest.fn(),
}));

jest.mock('../../../core/Performance/DeeplinkPerformance', () => ({
  handleDeeplinkNavigationStateChange: jest.fn(),
}));

jest.mock('../../../core/Performance/HomepageReady', () => ({
  handleHomepageReadyNavigationStateChange: jest.fn(),
}));

jest.mock('../../../core/Performance/startupStageSpans', () => ({
  markStartup: jest.fn(),
  noteStartupRouteChange: jest.fn(),
}));

jest.mock('../../../util/startup/preUnlockStartupTelemetry', () => ({
  markPreUnlockMilestone: jest.fn(),
}));

const mockCapturedNavContainerProps: {
  onStateChange?: (state?: NavigationState) => void;
  theme?: typeof DefaultTheme;
} = {};

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react') as typeof import('react');
  const actual = jest.requireActual(
    '@react-navigation/native',
  ) as typeof import('@react-navigation/native');

  const NavigationContainer = ReactActual.forwardRef(
    (
      props: {
        children?: React.ReactNode;
        onReady?: () => void;
        onStateChange?: (state?: NavigationState) => void;
        theme?: typeof actual.DefaultTheme;
      },
      ref: React.ForwardedRef<{ navigate: jest.Mock }>,
    ) => {
      mockCapturedNavContainerProps.onStateChange = props.onStateChange;
      mockCapturedNavContainerProps.theme = props.theme;

      if (typeof ref === 'function') {
        ref({ navigate: jest.fn() });
      }

      props.onReady?.();

      return props.children ?? null;
    },
  );
  NavigationContainer.displayName = 'NavigationContainer';

  return {
    ...actual,
    NavigationContainer,
  };
});

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({ children }: { children?: React.ReactNode }) =>
      children ?? null,
    Screen: ({
      children,
    }: {
      children?: React.ReactNode | (() => React.ReactNode);
    }) => (typeof children === 'function' ? children() : (children ?? null)),
  }),
}));

describe('NavigationProvider', () => {
  const mockDispatch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockCapturedNavContainerProps.onStateChange = undefined;
    mockCapturedNavContainerProps.theme = undefined;
    NavigationService.navigation =
      undefined as unknown as NavigationContainerRef<ParamListBase>;
    jest.mocked(NavigationService.getCurrentRoute).mockReturnValue(undefined);
    resetNavigationAnalyticsAttributionForTests();
    jest.mocked(useDispatch).mockReturnValue(mockDispatch);
  });

  it('renders children correctly', () => {
    const testMessage = 'Test Child Component';
    const { getByText } = render(
      <NavigationProvider>
        <Text>{testMessage}</Text>
      </NavigationProvider>,
    );

    expect(getByText(testMessage)).toBeOnTheScreen();
  });

  it('ends extended App Start when the navigation container is ready', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(endNavigationInitializationAppStart).toHaveBeenCalledTimes(1);
  });

  it('dispatches navigation ready action when ready', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(mockDispatch).toHaveBeenCalledWith(onNavigationReady());
  });

  it('sets navigation reference correctly', () => {
    expect(NavigationService.navigation).not.toBeDefined();

    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(NavigationService.navigation).toBeDefined();
    expect(NavigationService.navigation).toHaveProperty('navigate');
  });

  it('always registers the navigation container with Sentry regardless of init timing', () => {
    // registerNavigationContainer must be called unconditionally so that a
    // NavigationProvider that mounts before the fire-and-forget setupSentry()
    // finishes still wires up TTID/ui.load spans. E2E/test builds are handled
    // inside getNavIntegration() itself, which returns a no-op stub when
    // hasTestOverrides is true — there is no SDK-client guard here.
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    const mockIntegration = jest.mocked(getNavIntegration)();
    expect(mockIntegration.registerNavigationContainer).toHaveBeenCalledTimes(
      1,
    );
    expect(mockIntegration.registerNavigationContainer).toHaveBeenCalledWith(
      expect.objectContaining({ navigate: expect.any(Function) }),
    );
  });

  it('uses DefaultTheme with a transparent background', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(mockCapturedNavContainerProps.theme).toEqual({
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        background: 'transparent',
      },
    });
  });

  it('hands UIKit the dark navigation theme when the app theme is dark', () => {
    // The global test setup also mocks this module, so spy on the instance the
    // provider actually imports rather than relying on the file-level mock.
    const themeModule: typeof import('../../../util/theme') = jest.requireMock(
      '../../../util/theme',
    );
    jest.spyOn(themeModule, 'useTheme').mockReturnValue({
      ...themeModule.mockTheme,
      themeAppearance: AppThemeKey.dark,
    });

    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(mockCapturedNavContainerProps.theme).toEqual({
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        background: 'transparent',
      },
    });
  });

  it('reports the focused route chain to Deeplink Navigated on every state change', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    mockCapturedNavContainerProps.onStateChange?.({
      index: 0,
      routes: [
        {
          name: 'HomeNav',
          state: {
            index: 1,
            routes: [{ name: 'Wallet' }, { name: 'TrendingView' }],
          },
        },
      ],
    } as NavigationState);

    expect(handleDeeplinkNavigationStateChange).toHaveBeenCalledWith({
      focusedRouteNames: ['HomeNav', 'TrendingView'],
    });
    expect(handleHomepageReadyNavigationStateChange).toHaveBeenCalledWith({
      focusedRouteNames: ['HomeNav', 'TrendingView'],
    });
    expect(noteStartupRouteChange).toHaveBeenCalledWith([
      'HomeNav',
      'TrendingView',
    ]);
  });

  it('records the leaf route when a stack pushes', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );
    resetNavigationAnalyticsAttributionForTests();

    mockCapturedNavContainerProps.onStateChange?.({
      index: 0,
      routes: [
        {
          key: 'root',
          name: 'Root',
          state: {
            index: 0,
            routes: [{ key: 'wallet', name: 'WalletView' }],
          },
        },
      ],
    } as NavigationState);
    mockCapturedNavContainerProps.onStateChange?.({
      index: 0,
      routes: [
        {
          key: 'root',
          name: 'Root',
          state: {
            index: 1,
            routes: [
              { key: 'wallet', name: 'WalletView' },
              { key: 'tokens', name: 'TokensFullView' },
            ],
          },
        },
      ],
    } as NavigationState);

    expect(
      resolvePreviousScreenName({ name: 'TokensFullView', key: 'tokens' }),
    ).toBe('WalletView');
  });

  it('keeps the previous_screen names for direct Wallet and Browser tabs', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );
    resetNavigationAnalyticsAttributionForTests();

    const wallet = { key: 'wallet', name: Routes.WALLET.HOME };
    const browser = { key: 'browser', name: Routes.BROWSER.HOME };

    mockCapturedNavContainerProps.onStateChange?.({
      index: 0,
      routes: [
        {
          key: 'tabs',
          name: 'MainTabs',
          state: {
            index: 0,
            routes: [wallet, browser],
          },
        },
      ],
    } as NavigationState);
    mockCapturedNavContainerProps.onStateChange?.({
      index: 0,
      routes: [
        {
          key: 'tabs',
          name: 'MainTabs',
          state: {
            index: 1,
            routes: [wallet, browser],
          },
        },
      ],
    } as NavigationState);

    expect(resolvePreviousScreenName(browser)).toBe('WalletView');
    expect(resolvePreviousScreenName(wallet)).toBe('BrowserView');
  });

  it('records the current route when navigation is ready', () => {
    resetNavigationAnalyticsAttributionForTests();
    jest.mocked(NavigationService.getCurrentRoute).mockReturnValue({
      key: 'wallet-ready',
      name: 'WalletView',
      params: {},
    });

    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(
      resolvePreviousScreenName({ name: 'BrowserView', key: 'browser' }),
    ).toBe('WalletView');
  });

  it('ignores an undefined navigation state', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    mockCapturedNavContainerProps.onStateChange?.(undefined);

    expect(handleDeeplinkNavigationStateChange).not.toHaveBeenCalled();
    expect(handleHomepageReadyNavigationStateChange).not.toHaveBeenCalled();
    expect(noteStartupRouteChange).not.toHaveBeenCalled();
  });

  it('marks the start and end of navigation initialization for the startup recorder', () => {
    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(jest.mocked(markStartup).mock.calls).toEqual([
      ['navInitStart'],
      ['navReady'],
    ]);
    expect(markPreUnlockMilestone).toHaveBeenCalledWith('M2');
  });

  it('does not start a standalone Navigation Initialization trace', () => {
    jest.mocked(trace).mockClear();
    jest.mocked(endTrace).mockClear();

    render(
      <NavigationProvider>
        <View />
      </NavigationProvider>,
    );

    expect(trace).not.toHaveBeenCalledWith(
      expect.objectContaining({ name: TraceName.NavInit }),
    );
    expect(endTrace).not.toHaveBeenCalled();
  });
});
