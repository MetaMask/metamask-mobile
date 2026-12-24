import React from 'react';
import { ScrollView } from 'react-native';
import { act, fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import Tabs from './';
import { backgroundState } from '../../../util/test/initial-root-state';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../util/test/accountsControllerTestUtils';
import { BrowserViewSelectorsIDs } from '../../Views/BrowserTab/BrowserView.testIds';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { AnalyticsEventBuilder } from '../../../util/analytics/AnalyticsEventBuilder';
import {
  BROWSER_TABS_VISIBLE,
  getActiveTabScrollOffset,
} from './getActiveTabScrollOffset';

// Mock SafeAreaInsetsContext so the Consumer receives insets instead of null
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return {
    ...actual,
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
    SafeAreaInsetsContext: {
      ...actual.SafeAreaInsetsContext,
      Consumer: ({
        children,
      }: {
        children: (value: typeof insets) => React.ReactNode;
      }) => children(insets),
    },
  };
});

// Mock ButtonIcon to pass through testID and onPress
jest.mock('../../../component-library/components/Buttons/ButtonIcon', () => {
  const { TouchableOpacity, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      onPress,
      testID,
    }: {
      onPress?: () => void;
      testID?: string;
    }) => (
      <TouchableOpacity testID={testID} onPress={onPress}>
        <View />
      </TouchableOpacity>
    ),
    ButtonIconSizes: {
      Sm: 'sm',
      Md: 'md',
      Lg: 'lg',
    },
  };
});

const mockInitialState = {
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
    },
  },
};

jest.mock('../../../components/hooks/useAccounts', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  const { KeyringTypes } = require('@metamask/keyring-controller');

  return {
    useAccounts: () => ({
      accounts: [
        {
          name: 'Account 1',
          address: '0x0000000000000000000000000000000000000001',
          type: KeyringTypes.hd,
          yOffset: 0,
          isSelected: true,
          assets: {
            fiatBalance: '$0.00\n0 ETH',
          },
          balanceError: undefined,
        },
      ],
      evmAccounts: [
        {
          name: 'Account 1',
          address: '0x0000000000000000000000000000000000000001',
          type: KeyringTypes.hd,
          yOffset: 0,
          isSelected: true,
          assets: {
            fiatBalance: '$0.00\n0 ETH',
          },
          balanceError: undefined,
        },
      ],
      ensByAccountAddress: {},
    }),
  };
});

const mockTrackEvent = jest.fn();
const mockAddProperties = jest.fn().mockReturnThis();
const mockBuild = jest.fn().mockReturnValue({ event: 'test' });
const mockCreateEventBuilder = jest.fn(() => ({
  addProperties: mockAddProperties,
  build: mockBuild,
}));

jest.mock('../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
  },
}));

jest.mock('../../../util/analytics/AnalyticsEventBuilder');

(AnalyticsEventBuilder as Record<string, unknown>).createEventBuilder =
  mockCreateEventBuilder;

const mockTabs = [
  { id: 1, url: 'https://example.com', image: 'image1' },
  { id: 2, url: 'https://test.com', image: 'image2' },
];

describe('Tabs', () => {
  const mockNewTab = jest.fn().mockReturnValue(true);
  const mockCloseTab = jest.fn();
  const mockCloseTabsView = jest.fn();
  const mockSwitchToTab = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mock return values that get cleared by clearAllMocks
    mockAddProperties.mockReturnThis();
    mockBuild.mockReturnValue({ event: 'test' });
  });

  afterEach(() => {
    // Don't use resetAllMocks as it clears the mock implementation
  });

  describe('rendering', () => {
    it('renders tabs component with multiple tabs', () => {
      const { toJSON } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(toJSON()).not.toBeNull();
    });

    it('renders no tabs message when tabs array is empty', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={[]}
          activeTab={null}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(
        getByTestId(BrowserViewSelectorsIDs.NO_TABS_MESSAGE),
      ).toBeDefined();
    });

    it('renders with single tab', () => {
      const singleTab = [
        { id: 1, url: 'https://example.com', image: 'image1' },
      ];

      const { toJSON } = renderWithProvider(
        <Tabs
          tabs={singleTab}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(toJSON()).not.toBeNull();
    });

    it('renders top bar with back and add buttons', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(
        getByTestId(BrowserViewSelectorsIDs.TABS_BACK_BUTTON),
      ).toBeDefined();
      expect(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB)).toBeDefined();
    });

    it('renders tabs ScrollView when tabs exist', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });
  });

  describe('top bar interactions', () => {
    it('calls closeTabsView when back button is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.TABS_BACK_BUTTON));

      expect(mockCloseTabsView).toHaveBeenCalledTimes(1);
    });

    it('calls newTab but does not eagerly close tabs view when add button is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB));

      expect(mockNewTab).toHaveBeenCalledTimes(1);
      // closeTabsView is NOT called here; Browser's switchToTab closes
      // the tabs view via hideTabsAndUpdateUrl after the new tab is detected
      expect(mockCloseTabsView).not.toHaveBeenCalled();
    });

    it('tracks analytics event when add button is pressed', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB));

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.BROWSER_NEW_TAB,
      );
      expect(mockTrackEvent).toHaveBeenCalled();
    });

    it('tracks number of tabs when creating new tab', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB));

      expect(mockAddProperties).toHaveBeenCalledWith({
        option_chosen: 'Tabs View Top Bar',
        number_of_tabs: mockTabs.length,
      });
    });
  });

  describe('active row scroll', () => {
    const renderTabs = (
      tabs: { id: number; url: string; image: string }[],
      activeTab: number,
    ) =>
      renderWithProvider(
        <Tabs
          tabs={tabs}
          activeTab={activeTab}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

    const scrollTo = jest.mocked(ScrollView.prototype.scrollTo);

    const reportContentSize = (
      getByTestId: (testId: string) => {
        props: Record<string, unknown>;
      },
      height: number,
    ) => {
      const onContentSizeChange = getByTestId(
        BrowserViewSelectorsIDs.TABS_COMPONENT,
      ).props.onContentSizeChange;
      if (typeof onContentSizeChange !== 'function') {
        throw new Error('tabs content size handler was not rendered');
      }
      act(() => {
        onContentSizeChange(320, height);
      });
    };

    it('waits for a content height before scrolling the active row into view', () => {
      const manyTabs = Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        url: `https://tab${i + 1}.com`,
        image: `image${i + 1}`,
      }));
      const activeTabId = 15;

      const { getByTestId } = renderTabs(manyTabs, activeTabId);

      expect(scrollTo).not.toHaveBeenCalled();

      reportContentSize(getByTestId, 0);
      expect(scrollTo).not.toHaveBeenCalled();

      reportContentSize(getByTestId, 4000);

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({
        x: 0,
        y: getActiveTabScrollOffset(
          manyTabs,
          activeTabId,
          BROWSER_TABS_VISIBLE,
        ),
        animated: true,
      });
    });

    it('does not scroll when every tab fits in the grid', () => {
      const fewTabs = [
        { id: 1, url: 'https://tab1.com', image: 'image1' },
        { id: 2, url: 'https://tab2.com', image: 'image2' },
      ];

      const { getByTestId } = renderTabs(fewTabs, 1);

      reportContentSize(getByTestId, 800);

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('scrolls to the active row when that row is below the fold', () => {
      const manyTabs = Array.from({ length: 30 }, (_, i) => ({
        id: i + 1,
        url: `https://tab${i + 1}.com`,
        image: `image${i + 1}`,
      }));

      const { getByTestId } = renderTabs(manyTabs, 21);

      reportContentSize(getByTestId, 5000);

      expect(scrollTo).toHaveBeenCalledWith({
        x: 0,
        y: getActiveTabScrollOffset(manyTabs, 21, BROWSER_TABS_VISIBLE),
        animated: true,
      });
    });

    it('does not scroll when the tabs view closes before layout', () => {
      const manyTabs = Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        url: `https://tab${i + 1}.com`,
        image: `image${i + 1}`,
      }));

      const { unmount } = renderTabs(manyTabs, 15);

      unmount();

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('keeps the first content-size scroll when the grid reports size again', () => {
      const manyTabs = Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        url: `https://tab${i + 1}.com`,
        image: `image${i + 1}`,
      }));

      const { getByTestId } = renderTabs(manyTabs, 15);

      reportContentSize(getByTestId, 4000);
      reportContentSize(getByTestId, 4200);

      expect(scrollTo).toHaveBeenCalledTimes(1);
    });
  });

  describe('edge cases', () => {
    it('handles null activeTab gracefully', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={null}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      // Component renders successfully
      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles undefined activeTab gracefully', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={undefined}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles tabs with special characters in URLs', () => {
      const specialTabs = [
        {
          id: 1,
          url: 'https://example.com/path?query=test&param=value#hash',
          image: 'image1',
        },
      ];

      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={specialTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles tabs with long URLs', () => {
      const longUrlTabs = [
        {
          id: 1,
          url: 'https://example.com/' + 'a'.repeat(1000),
          image: 'image1',
        },
      ];

      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={longUrlTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles empty URL in tab', () => {
      const emptyUrlTabs = [{ id: 1, url: '', image: 'image1' }];

      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={emptyUrlTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles large number of tabs', () => {
      const manyTabs = Array.from({ length: 50 }, (_, i) => ({
        id: i + 1,
        url: `https://tab${i + 1}.com`,
        image: `image${i + 1}`,
      }));

      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={manyTabs}
          activeTab={25}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });
  });

  describe('componentDidUpdate', () => {
    it('handles rerender when tabs change', () => {
      const initialTabs = [{ id: 1, url: 'https://tab1.com', image: 'image1' }];

      const { rerender, getByTestId } = renderWithProvider(
        <Tabs
          tabs={initialTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();

      // Add a new tab
      const updatedTabs = [
        ...initialTabs,
        { id: 2, url: 'https://tab2.com', image: 'image2' },
      ];

      rerender(
        <Tabs
          tabs={updatedTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
      );

      // Component still renders correctly after update
      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });

    it('handles rerender when activeTab changes', () => {
      const { rerender, getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();

      // Change active tab
      rerender(
        <Tabs
          tabs={mockTabs}
          activeTab={2}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
      );

      // Component still renders correctly after active tab change
      expect(getByTestId(BrowserViewSelectorsIDs.TABS_COMPONENT)).toBeDefined();
    });
  });

  describe('analytics tracking', () => {
    it('tracks new tab event with correct properties', () => {
      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={mockTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB));

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.BROWSER_NEW_TAB,
      );

      expect(mockAddProperties).toHaveBeenCalledWith({
        option_chosen: 'Tabs View Top Bar',
        number_of_tabs: 2,
      });
      expect(mockBuild).toHaveBeenCalled();
    });

    it('tracks event with different tab counts', () => {
      const threeTabs = [
        { id: 1, url: 'https://tab1.com', image: 'image1' },
        { id: 2, url: 'https://tab2.com', image: 'image2' },
        { id: 3, url: 'https://tab3.com', image: 'image3' },
      ];

      const { getByTestId } = renderWithProvider(
        <Tabs
          tabs={threeTabs}
          activeTab={1}
          newTab={mockNewTab}
          closeTab={mockCloseTab}
          closeTabsView={mockCloseTabsView}
          switchToTab={mockSwitchToTab}
        />,
        { state: mockInitialState },
      );

      fireEvent.press(getByTestId(BrowserViewSelectorsIDs.ADD_NEW_TAB));

      expect(mockAddProperties).toHaveBeenCalledWith({
        option_chosen: 'Tabs View Top Bar',
        number_of_tabs: 3,
      });
    });
  });
});
