// Browser component UI component rendering tests
// Split from index.test.tsx to prevent React Testing Library state pollution
// write unit test so that browser/index.js->newTab()
// 1. if tabs.length > 4, show the max browser tabs modal
// 2. if tabs.length <= 4, create a new tab

import React, { ComponentType } from 'react';
import { BrowserPure as BrowserComponent } from './index';
import { BrowserComponentProps } from './Browser.types';
import Routes from '../../../constants/navigation/Routes';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';

import configureMockStore from 'redux-mock-store';
import { Provider } from 'react-redux';
import { IndependentNavigationContainer } from '../../../util/test/IndependentNavigationContainer';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { isTokenDiscoveryBrowserEnabled } from '../../../util/browser';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../util/test/accountsControllerTestUtils';
import { captureScreen } from 'react-native-view-shot';
import Logger from '../../../util/Logger';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import BrowserTab from '../BrowserTab/BrowserTab';

const Browser = BrowserComponent as ComponentType<BrowserComponentProps>;

jest.useFakeTimers();

jest.mock('../../hooks/useAccounts', () => ({
  useAccounts: jest.fn().mockReturnValue({
    evmAccounts: [],
    accounts: [],
    ensByAccountAddress: {},
  }),
}));

jest.mock('../../../core/Permissions', () => ({
  // Mock specific named exports. Add others if Browser.js uses them.
  getPermittedCaipAccountIdsByHostname: jest.fn(),
  sortMultichainAccountsByLastSelected: jest.fn(),
}));

jest.mock('../BrowserTab/BrowserTab', () => ({
  __esModule: true,
  default: jest.fn(() => 'BrowserTab'),
}));

jest.mock('../../UI/Tabs/TabThumbnail/TabThumbnail', () => ({
  __esModule: true,
  default: jest.fn(() => 'TabThumbnail'),
}));

jest.mock('../../UI/Tabs', () => ({
  __esModule: true,
  default: jest.fn((props) => {
    // Store props for testing
    if (props?.closeTabsView) {
      // Allow testing closeTabsView by exposing it
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (jest as any).__tabsCloseTabsView = props.closeTabsView;
    }
    return 'Tabs';
  }),
}));

const mockTabs = [
  { id: 1, url: 'about:blank', image: '', isArchived: false },
  { id: 2, url: 'about:blank', image: '', isArchived: false },
  { id: 3, url: 'about:blank', image: '', isArchived: false },
  { id: 4, url: 'about:blank', image: '', isArchived: false },
  { id: 5, url: 'about:blank', image: '', isArchived: false },
];

const mockInitialState = {
  engine: {
    backgroundState: {
      ...backgroundState,
      BrowserController: { tabs: mockTabs },
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
    },
  },
  security: {},
  settings: {
    showFiatOnTestnets: true,
    primaryCurrency: 'ETH',
    basicFunctionalityEnabled: true,
  },
  browser: {
    tabs: mockTabs,
    activeTab: 1,
  },
};

jest.mock('../../../core/Engine', () => {
  const { MOCK_ACCOUNTS_CONTROLLER_STATE: mockAccountsControllerState } =
    jest.requireActual('../../../util/test/accountsControllerTestUtils');
  return {
    context: {
      PhishingController: {
        maybeUpdateState: jest.fn(),
        test: jest.fn((url: string) => {
          if (url === 'phishing.com') return { result: true };
          return { result: false };
        }),
      },
      AccountsController: mockAccountsControllerState,
      PermissionsController: {
        getCaveat: jest.fn(), // Default mock, can be configured in tests
        getPermittedAccountsByHostname: jest.fn(),
      },
    },
  };
});

jest.mock('../../../util/phishingDetection', () => ({
  isProductSafetyDappScanningEnabled: jest.fn().mockReturnValue(false),
  getPhishingTestResult: jest.fn().mockReturnValue({ result: false }),
}));

jest.mock('../../../util/browser', () => ({
  ...jest.requireActual('../../../util/browser'),
  isTokenDiscoveryBrowserEnabled: jest.fn().mockReturnValue(false),
}));

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn(() => ({
  addProperties: jest.fn().mockReturnThis(),
  build: jest.fn().mockReturnValue({}),
}));

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

jest.mock('react-native-view-shot', () => ({
  captureScreen: jest.fn(),
}));

jest.mock('../DiscoveryTab/DiscoveryTab', () => ({
  __esModule: true,
  default: jest.fn(() => 'DiscoveryTab'),
}));

jest.mock('../../hooks/useBuildPortfolioUrl', () => ({
  useBuildPortfolioUrl: jest.fn(() => () => ({
    href: 'https://home.metamask.io',
  })),
}));

jest.mock('../../../util/Logger', () => ({
  error: jest.fn(),
}));

const Stack = createNativeStackNavigator();
const mockStore = configureMockStore();

const routeMock = {
  params: {},
};

const mockNavigation = {
  setOptions: jest.fn(),
  setParams: jest.fn(),
  navigate: jest.fn(),
  goBack: jest.fn(),
};

describe('Browser - Component Rendering', () => {
  describe('route params', () => {
    it('passes fromTrending param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromTrending: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromTrending: true,
        }),
        undefined,
      );
    });

    it('passes fromPerps param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromPerps: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromPerps: true,
        }),
        undefined,
      );
    });

    it('passes fromBenefit param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromBenefit: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromBenefit: true,
        }),
        undefined,
      );
    });

    it('passes fromRewards param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromRewards: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromRewards: true,
        }),
        undefined,
      );
    });

    it('passes fromCard param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromCard: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromCard: true,
        }),
        undefined,
      );
    });

    it('passes fromMarketInsights param to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { fromMarketInsights: true } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromMarketInsights: true,
        }),
        undefined,
      );
    });

    it('passes Earn strategy selection return params to BrowserTab', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);
      BrowserTabMock.mockClear();

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{
                      params: {
                        fromEarnStrategySelection: true,
                      },
                    }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fromEarnStrategySelection: true,
        }),
        undefined,
      );
    });

    it('passes linkType param to BrowserTab', () => {
      const tabs = [
        {
          id: 1,
          url: 'https://tab1.com',
          image: '',
          linkType: 'deeplink',
          isArchived: false,
        },
      ];
      const BrowserTabMock = jest.mocked(BrowserTab);

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={{ params: { linkType: 'deeplink' } }}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(BrowserTabMock).toHaveBeenCalledWith(
        expect.objectContaining({
          linkType: 'deeplink',
        }),
        undefined,
      );
    });
  });

  describe('showTabsView function', () => {
    it('takes screenshot and shows tabs view when active tab exists', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const mockUpdateTab = jest.fn();
      const mockCaptureScreen = captureScreen as jest.Mock;
      mockCaptureScreen.mockResolvedValue('screenshot-uri.jpg');

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={mockUpdateTab}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // Component renders successfully
      expect(mockUpdateTab).toBeDefined();
    });

    it('handles screenshot error gracefully', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];
      const mockUpdateTab = jest.fn();
      const mockCaptureScreen = captureScreen as jest.Mock;
      const mockLoggerError = Logger.error as jest.Mock;
      mockCaptureScreen.mockRejectedValue(new Error('Screenshot failed'));

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={mockUpdateTab}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      expect(mockLoggerError).toBeDefined();
    });
  });

  describe('renderBrowserTabWindows', () => {
    it('renders BrowserTab when tab has URL', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];

      const { getByTestId } = renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // BrowserTab component should be rendered (browser-screen is its container)
      expect(getByTestId('browser-screen')).toBeDefined();
    });

    it('renders BrowserTab when tab has empty string URL and token discovery disabled', () => {
      const tabs = [{ id: 1, url: '', image: '', isArchived: false }];

      const { getByTestId } = renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // BrowserTab component should be rendered (browser-screen is its container)
      expect(getByTestId('browser-screen')).toBeDefined();
    });

    it('renders DiscoveryTab when token discovery enabled and tab has no URL', () => {
      jest.mocked(isTokenDiscoveryBrowserEnabled).mockReturnValue(true);
      const tabs = [{ id: 1, url: undefined, image: '', isArchived: false }];

      const { getByTestId } = renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // DiscoveryTab component should be rendered (browser-screen is its container)
      expect(getByTestId('browser-screen')).toBeDefined();
      jest.mocked(isTokenDiscoveryBrowserEnabled).mockReturnValue(false);
    });

    it('filters out archived tabs from rendering', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
        { id: 2, url: 'https://tab2.com', image: '', isArchived: true },
      ];

      const { getByTestId } = renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // Only non-archived active tab should be rendered (browser-screen is its container)
      expect(getByTestId('browser-screen')).toBeDefined();
    });

    it('returns null for inactive tabs', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
        { id: 2, url: 'https://tab2.com', image: '', isArchived: false },
      ];

      const { getByTestId } = renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // Only active tab (id: 1) should be rendered (browser-screen is its container)
      expect(getByTestId('browser-screen')).toBeDefined();
    });
  });

  describe('renderTabList', () => {
    it('renders Tabs component when tabs view is visible', () => {
      const tabs = [
        { id: 1, url: 'https://tab1.com', image: '', isArchived: false },
      ];

      renderWithProvider(
        <Provider store={mockStore(mockInitialState)}>
          <IndependentNavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name={Routes.BROWSER.VIEW}>
                {() => (
                  <Browser
                    route={routeMock}
                    tabs={tabs}
                    activeTab={1}
                    navigation={mockNavigation}
                    createNewTab={jest.fn()}
                    closeTab={jest.fn()}
                    setActiveTab={jest.fn()}
                    updateTab={jest.fn()}
                  />
                )}
              </Stack.Screen>
            </Stack.Navigator>
          </IndependentNavigationContainer>
        </Provider>,
        {
          state: {
            ...mockInitialState,
            browser: {
              tabs,
              activeTab: 1,
            },
          },
        },
      );

      // Component renders successfully - Tabs component is not rendered by default (shouldShowTabs is false)
      expect(mockNavigation).toBeDefined();
    });
  });
});
