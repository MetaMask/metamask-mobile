// Third party dependencies.
import React from 'react';
import { render, fireEvent, act, screen } from '@testing-library/react-native';
import { View } from 'react-native';

// External dependencies.
import { Text } from '@metamask/design-system-react-native';

// Internal dependencies.
import TabsList, { TAB_LOAD_FALLBACK_TIMEOUT_MS } from './TabsList';
import { TabViewProps, TabsListRef } from './TabsList.types';

const idleDeadline: IdleDeadline = {
  didTimeout: false,
  timeRemaining: () => 0,
};

const originalRequestIdleCallback = globalThis.requestIdleCallback;
const originalCancelIdleCallback = globalThis.cancelIdleCallback;

const installImmediateIdleCallback = () => {
  globalThis.requestIdleCallback = jest.fn((callback: IdleRequestCallback) => {
    callback(idleDeadline);
    return 1;
  });
  globalThis.cancelIdleCallback = jest.fn();
};

const installDeferredIdleCallback = () => {
  const pending = new Map<number, () => void>();
  let nextId = 1;
  const cancelIdle = jest.fn();
  globalThis.cancelIdleCallback = cancelIdle;
  globalThis.requestIdleCallback = jest.fn((callback: IdleRequestCallback) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, () => {
      callback(idleDeadline);
    });
    return id;
  });

  return {
    pending,
    cancelIdleCallback: cancelIdle,
    run(id: number) {
      pending.get(id)?.();
    },
  };
};

describe('TabsList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    installImmediateIdleCallback();
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.requestIdleCallback = originalRequestIdleCallback;
    globalThis.cancelIdleCallback = originalCancelIdleCallback;
  });

  it('renders correctly with multiple tabs', () => {
    // Arrange
    const tabs = ['Tab 1', 'Tab 2', 'Tab 3'];

    // Act
    const { getByText, queryByText } = render(
      <TabsList>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert - first tab is active by default; other tabs are not yet rendered
    expect(getByText('Tab 1 Content')).toBeOnTheScreen();
    expect(queryByText('Tab 2 Content')).toBeNull();
    expect(queryByText('Tab 3 Content')).toBeNull();
  });

  it('displays correct initial tab content with on-demand loading', async () => {
    // Arrange
    const tabs = [
      { label: 'Tokens', content: 'Tokens Content' },
      { label: 'NFTs', content: 'NFTs Content' },
    ];

    // Act
    const { getByText, queryByText, getAllByText } = render(
      <TabsList initialActiveIndex={0}>
        {tabs.map((tab, index) => (
          <View
            key={`tab${index}`}
            {...({ tabLabel: tab.label } as TabViewProps)}
          >
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert - active tab is loaded immediately
    expect(getByText('Tokens Content')).toBeOnTheScreen();

    // Other tabs should not be loaded yet (on-demand loading)
    expect(queryByText('NFTs Content')).toBeNull();

    // When user clicks the NFTs tab, it should load
    await act(async () => {
      fireEvent.press(getAllByText('NFTs')[0]);
    });

    expect(getByText('NFTs Content')).toBeOnTheScreen();
  });

  it('switches tab content when tab is pressed', () => {
    // Arrange
    const tabs = [
      { label: 'Tokens', content: 'Tokens Content' },
      { label: 'NFTs', content: 'NFTs Content' },
    ];

    // Act
    const { getByText, getAllByText } = render(
      <TabsList>
        {tabs.map((tab, index) => (
          <View
            key={`tab${index}`}
            {...({ tabLabel: tab.label } as TabViewProps)}
          >
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Switch to second tab
    fireEvent.press(getAllByText('NFTs')[0]);

    // Assert - NFTs content should be on screen
    expect(getByText('NFTs Content')).toBeOnTheScreen();
  });

  it('calls onChangeTab callback when tab changes', async () => {
    // Arrange
    const mockOnChangeTab = jest.fn();
    const tabs = ['Tab 1', 'Tab 2'];

    // Act
    const { getAllByText } = render(
      <TabsList onChangeTab={mockOnChangeTab}>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    await act(async () => {
      fireEvent.press(getAllByText('Tab 2')[0]);
    });

    // Assert
    expect(mockOnChangeTab).toHaveBeenCalledWith({
      i: 1,
      ref: expect.any(Object),
    });
  });

  it('does not change to disabled tabs when pressed', () => {
    // Arrange
    const mockOnChangeTab = jest.fn();
    const tabs = [
      { label: 'Tab 1', content: 'Tab 1 Content' },
      { label: 'Tab 2 (Disabled)', content: 'Tab 2 Content' },
    ];

    // Act
    const { getAllByText, getByText } = render(
      <TabsList onChangeTab={mockOnChangeTab}>
        <View key="tab0" {...({ tabLabel: tabs[0].label } as TabViewProps)}>
          <Text>{tabs[0].content}</Text>
        </View>
        <View
          key="tab1"
          {...({ tabLabel: tabs[1].label, isDisabled: true } as TabViewProps)}
        >
          <Text>{tabs[1].content}</Text>
        </View>
      </TabsList>,
    );

    fireEvent.press(getAllByText('Tab 2 (Disabled)')[0]);

    // Assert
    expect(mockOnChangeTab).not.toHaveBeenCalled();
    expect(getByText('Tab 1 Content')).toBeOnTheScreen(); // Should still show first tab
  });

  it('exposes goToTabIndex method via ref', async () => {
    // Arrange
    const ref = React.createRef<TabsListRef>();
    const tabs = ['Tab 1', 'Tab 2', 'Tab 3'];

    // Act
    const { getByText } = render(
      <TabsList ref={ref}>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Navigate to second tab via ref
    await act(async () => {
      ref.current?.goToTabIndex(1);
    });

    // Assert
    expect(getByText('Tab 2 Content')).toBeOnTheScreen();
  });

  it('goToTabIndex loads target tab immediately', async () => {
    const ref = React.createRef<TabsListRef>();
    const tabs = ['Tab 1', 'Tab 2'];

    const { getByText } = render(
      <TabsList ref={ref}>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Act
    await act(async () => {
      ref.current?.goToTabIndex(1);
    });

    // Assert
    expect(getByText('Tab 2 Content')).toBeOnTheScreen();
  });

  it('renders initial active tab immediately', () => {
    // Act
    const { getByText } = render(
      <TabsList initialActiveIndex={0}>
        <View {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
          <Text>Content 1</Text>
        </View>
        <View {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
          <Text>Content 2</Text>
        </View>
      </TabsList>,
    );

    // Assert
    expect(getByText('Content 1')).toBeOnTheScreen();
  });

  it('loads target tab on user press immediately', async () => {
    // Arrange
    const { getAllByText, getByText } = render(
      <TabsList initialActiveIndex={0}>
        <View {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
          <Text>Content 1</Text>
        </View>
        <View {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
          <Text>Content 2</Text>
        </View>
      </TabsList>,
    );

    // Act
    await act(async () => {
      fireEvent.press(getAllByText('Tab 2')[0]);
    });

    // Assert
    expect(getByText('Content 2')).toBeOnTheScreen();
  });

  it('exposes getCurrentIndex method via ref', () => {
    // Arrange
    const ref = React.createRef<TabsListRef>();
    const tabs = ['Tab 1', 'Tab 2'];

    // Act
    render(
      <TabsList ref={ref} initialActiveIndex={1}>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert
    expect(ref.current?.getCurrentIndex()).toBe(1);
  });

  it('goToTabIndex method respects disabled tabs', async () => {
    // Arrange
    const ref = React.createRef<TabsListRef>();
    const tabs = [
      { label: 'Tab 1', content: 'Tab 1 Content' },
      { label: 'Tab 2', content: 'Tab 2 Content' },
      { label: 'Tab 3', content: 'Tab 3 Content' },
    ];

    // Act
    const { getByText } = render(
      <TabsList ref={ref} initialActiveIndex={0}>
        <View key="tab0" {...({ tabLabel: tabs[0].label } as TabViewProps)}>
          <Text>{tabs[0].content}</Text>
        </View>
        <View
          key="tab1"
          {...({ tabLabel: tabs[1].label, isDisabled: true } as TabViewProps)}
        >
          <Text>{tabs[1].content}</Text>
        </View>
        <View key="tab2" {...({ tabLabel: tabs[2].label } as TabViewProps)}>
          <Text>{tabs[2].content}</Text>
        </View>
      </TabsList>,
    );

    // Try to navigate to disabled tab
    await act(async () => {
      ref.current?.goToTabIndex(1);
    });

    // Should still be on first tab
    expect(getByText('Tab 1 Content')).toBeOnTheScreen();
    expect(ref.current?.getCurrentIndex()).toBe(0);

    // Navigate to enabled tab should work
    await act(async () => {
      ref.current?.goToTabIndex(2);
    });

    expect(getByText('Tab 3 Content')).toBeOnTheScreen();
    expect(ref.current?.getCurrentIndex()).toBe(2);
  });

  it('handles empty children gracefully', () => {
    // Act — should not throw
    expect(() => render(<TabsList>{[]}</TabsList>)).not.toThrow();
  });

  it('renders with initial page set to specific index', () => {
    // Arrange
    const tabs = [
      { label: 'First', content: 'First Content' },
      { label: 'Second', content: 'Second Content' },
      { label: 'Third', content: 'Third Content' },
    ];

    // Act
    const { getByText } = render(
      <TabsList initialActiveIndex={2}>
        {tabs.map((tab, index) => (
          <View
            key={`tab${index}`}
            {...({ tabLabel: tab.label } as TabViewProps)}
          >
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert
    expect(getByText('Third Content')).toBeOnTheScreen();
  });

  it('passes BoxProps to underlying Box component', () => {
    // Arrange
    const tabs = ['Tab 1', 'Tab 2'];

    // Act
    const { getByText } = render(
      <TabsList className="bg-background-alternative" padding={4}>
        {tabs.map((label, index) => (
          <View key={`tab${index}`} {...({ tabLabel: label } as TabViewProps)}>
            <Text>{label} Content</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert - BoxProps accepted; first tab content renders correctly
    expect(getByText('Tab 1 Content')).toBeOnTheScreen();
  });

  it('handles all tabs disabled by setting activeIndex to -1', () => {
    // Arrange
    const ref = React.createRef<TabsListRef>();
    const tabs = [
      { label: 'Tab 1', content: 'Tab 1 Content' },
      { label: 'Tab 2', content: 'Tab 2 Content' },
    ];

    // Act
    render(
      <TabsList ref={ref} initialActiveIndex={0}>
        <View
          key="tab0"
          {...({ tabLabel: tabs[0].label, isDisabled: true } as TabViewProps)}
        >
          <Text>{tabs[0].content}</Text>
        </View>
        <View
          key="tab1"
          {...({ tabLabel: tabs[1].label, isDisabled: true } as TabViewProps)}
        >
          <Text>{tabs[1].content}</Text>
        </View>
      </TabsList>,
    );

    // Assert - activeIndex set to -1 when all tabs are disabled
    expect(ref.current?.getCurrentIndex()).toBe(-1);
  });

  it('switches to first enabled tab when initialActiveIndex points to disabled tab', () => {
    // Arrange
    const ref = React.createRef<TabsListRef>();
    const tabs = [
      { label: 'Disabled Tab', content: 'Disabled Content' },
      { label: 'Active Tab', content: 'Active Content' },
      { label: 'Another Tab', content: 'Another Content' },
    ];

    // Act
    const { getByText } = render(
      <TabsList ref={ref} initialActiveIndex={0}>
        <View
          key="tab0"
          {...({ tabLabel: tabs[0].label, isDisabled: true } as TabViewProps)}
        >
          <Text>{tabs[0].content}</Text>
        </View>
        <View key="tab1" {...({ tabLabel: tabs[1].label } as TabViewProps)}>
          <Text>{tabs[1].content}</Text>
        </View>
        <View key="tab2" {...({ tabLabel: tabs[2].label } as TabViewProps)}>
          <Text>{tabs[2].content}</Text>
        </View>
      </TabsList>,
    );

    // Assert - Should switch to first enabled tab (index 1) when initial tab is disabled
    expect(ref.current?.getCurrentIndex()).toBe(1);
    expect(getByText('Active Content')).toBeOnTheScreen();
  });

  it('preserves active tab selection when tabs array changes dynamically', () => {
    // Arrange - Create initial tabs with Perps tab
    const initialTabs = [
      { key: 'tokens-tab', label: 'Tokens', content: 'Tokens Content' },
      { key: 'perps-tab', label: 'Perps', content: 'Perps Content' },
      { key: 'nfts-tab', label: 'NFTs', content: 'NFTs Content' },
    ];

    const { rerender, getByText, getAllByText, queryByText } = render(
      <TabsList>
        {initialTabs.map((tab) => (
          <View key={tab.key} {...({ tabLabel: tab.label } as TabViewProps)}>
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // First, verify initial state
    expect(getByText('Tokens Content')).toBeOnTheScreen();

    // Act - Switch to Perps tab (index 1)
    fireEvent.press(getAllByText('Perps')[0]);

    // Assert - Perps content should be visible after clicking
    expect(getByText('Perps Content')).toBeOnTheScreen();

    // Create tabs without Perps (simulating when isPerpsEnabled becomes false)
    const tabsWithoutPerps = [
      { key: 'tokens-tab', label: 'Tokens', content: 'Tokens Content' },
      { key: 'nfts-tab', label: 'NFTs', content: 'NFTs Content' },
    ];

    // Act - Simulate tabs change (Perps removed - like when isPerpsEnabled becomes false)
    rerender(
      <TabsList>
        {tabsWithoutPerps.map((tab) => (
          <View key={tab.key} {...({ tabLabel: tab.label } as TabViewProps)}>
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert - When Perps tab is removed, should fallback to first available tab
    expect(queryByText('Perps Content')).toBeNull();
    // Since activeIndex was 1 and Perps is removed, it should show NFTs (now at index 1)
    expect(getByText('NFTs Content')).toBeOnTheScreen();

    // Create tabs with Perps again (simulating when isPerpsEnabled becomes true again)
    const tabsWithPerpsAgain = [
      { key: 'tokens-tab', label: 'Tokens', content: 'Tokens Content' },
      { key: 'perps-tab', label: 'Perps', content: 'Perps Content' },
      { key: 'nfts-tab', label: 'NFTs', content: 'NFTs Content' },
    ];

    // Act - Simulate tabs change (Perps added back - like when isPerpsEnabled becomes true again)
    rerender(
      <TabsList>
        {tabsWithPerpsAgain.map((tab) => (
          <View key={tab.key} {...({ tabLabel: tab.label } as TabViewProps)}>
            <Text>{tab.content}</Text>
          </View>
        ))}
      </TabsList>,
    );

    // Assert - The fix should preserve the Perps selection by key!
    // When Perps is re-added, the component finds it by key and restores the user's selection
    expect(getByText('Perps Content')).toBeOnTheScreen();
    expect(queryByText('NFTs Content')).toBeNull();

    // This demonstrates that the fix is working: the user's Perps selection was preserved
    // even when the tab was temporarily removed and re-added
  });

  describe('Content Loading', () => {
    const renderTwoTabs = () =>
      render(
        <TabsList initialActiveIndex={0}>
          <View {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Content 1</Text>
          </View>
          <View {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Content 2</Text>
          </View>
        </TabsList>,
      );

    it('loads the active tab from an idle callback', () => {
      const { getByText } = renderTwoTabs();

      expect(getByText('Content 1')).toBeOnTheScreen();
      expect(globalThis.requestIdleCallback).toHaveBeenCalled();
    });

    it('holds the first tab body until idle or the fallback timeout', async () => {
      jest.useFakeTimers();
      installDeferredIdleCallback();

      const { getByText, queryByText } = renderTwoTabs();

      expect(queryByText('Content 1')).toBeNull();
      expect(queryByText('Content 2')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });

      expect(getByText('Content 1')).toBeOnTheScreen();
      expect(queryByText('Content 2')).toBeNull();
    });

    it('defers loading of inactive tabs until switched to', () => {
      const { queryByText } = renderTwoTabs();

      expect(queryByText('Content 2')).toBeNull();
    });

    it('cancels earlier tab loads when the active tab changes first', async () => {
      jest.useFakeTimers();
      const idle = installDeferredIdleCallback();
      const { getAllByText, getByText, queryByText } = render(
        <TabsList initialActiveIndex={0}>
          <View {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Content 1</Text>
          </View>
          <View {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Content 2</Text>
          </View>
          <View {...({ tabLabel: 'Tab 3' } as TabViewProps)}>
            <Text>Content 3</Text>
          </View>
        </TabsList>,
      );

      await act(async () => {
        fireEvent.press(getAllByText('Tab 2')[0]);
        fireEvent.press(getAllByText('Tab 3')[0]);
      });

      expect(idle.cancelIdleCallback).toHaveBeenCalled();
      expect(queryByText('Content 1')).toBeNull();
      expect(queryByText('Content 2')).toBeNull();
      expect(queryByText('Content 3')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });

      expect(queryByText('Content 1')).toBeNull();
      expect(queryByText('Content 2')).toBeNull();
      expect(getByText('Content 3')).toBeOnTheScreen();
    });

    it('does not re-schedule loading for already-loaded tabs', async () => {
      const requestIdle = jest.mocked(globalThis.requestIdleCallback);
      const { getAllByText, getByText } = renderTwoTabs();

      await act(async () => {
        fireEvent.press(getAllByText('Tab 2')[0]);
      });

      const callCountAfterFirstLoad = requestIdle?.mock.calls.length;

      await act(async () => {
        fireEvent.press(getAllByText('Tab 1')[0]);
      });

      expect(getByText('Content 1')).toBeOnTheScreen();
      expect(requestIdle).toHaveBeenCalledTimes(callCountAfterFirstLoad ?? 0);
    });

    it('keeps the current tab fallback when a cancelled idle callback runs', async () => {
      jest.useFakeTimers();
      const idle = installDeferredIdleCallback();
      const { getAllByText, getByText, queryByText } = renderTwoTabs();

      expect(queryByText('Content 1')).toBeNull();

      await act(async () => {
        fireEvent.press(getAllByText('Tab 2')[0]);
      });

      await act(async () => {
        idle.run(1);
      });

      expect(queryByText('Content 2')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });

      expect(getByText('Content 2')).toBeOnTheScreen();
    });

    it('loads the next tab from the fallback when idle does not run', async () => {
      jest.useFakeTimers();
      installDeferredIdleCallback();
      const { getAllByText, getByText, queryByText } = renderTwoTabs();

      expect(queryByText('Content 1')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });
      expect(getByText('Content 1')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(getAllByText('Tab 2')[0]);
      });
      expect(queryByText('Content 2')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });
      expect(getByText('Content 2')).toBeOnTheScreen();
    });

    it('cancels the first-load wait on unmount', async () => {
      jest.useFakeTimers();
      const idle = installDeferredIdleCallback();
      const { unmount } = renderTwoTabs();

      unmount();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
        idle.run(1);
      });

      expect(idle.cancelIdleCallback).toHaveBeenCalled();
    });

    it('does not lose a scheduled load across a rerender', async () => {
      jest.useFakeTimers();
      installDeferredIdleCallback();
      const renderTabs = () => (
        <TabsList initialActiveIndex={0}>
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Content 1</Text>
          </View>
          <View key="tab2" {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Content 2</Text>
          </View>
        </TabsList>
      );

      const { getAllByText, getByText, queryByText, rerender } =
        render(renderTabs());

      expect(queryByText('Content 1')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });
      expect(getByText('Content 1')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(getAllByText('Tab 2')[0]);
      });
      expect(queryByText('Content 2')).toBeNull();

      rerender(renderTabs());

      await act(async () => {
        jest.advanceTimersByTime(TAB_LOAD_FALLBACK_TIMEOUT_MS);
      });
      expect(getByText('Content 2')).toBeOnTheScreen();
    });
  });

  describe('End Accessory', () => {
    it('passes endAccessory from child props to the tab', () => {
      const { getByTestId, queryByTestId } = render(
        <TabsList testID="tabs-list">
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Tab 1 Content</Text>
          </View>
          <View
            key="tab2"
            {...({
              tabLabel: 'Tab 2',
              endAccessory: <View testID="tab-2-end-accessory" />,
            } as TabViewProps)}
          >
            <Text>Tab 2 Content</Text>
          </View>
        </TabsList>,
      );

      expect(getByTestId('tab-2-end-accessory')).toBeOnTheScreen();
      expect(queryByTestId('tab-1-end-accessory')).toBeNull();
    });
  });

  describe('Gesture Detection', () => {
    it('renders with GestureDetector wrapper', () => {
      // Arrange & Act
      const { getByTestId } = render(
        <TabsList testID="tabs-list">
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Tab 1 Content</Text>
          </View>
          <View key="tab2" {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Tab 2 Content</Text>
          </View>
        </TabsList>,
      );

      // Assert - Component should render with gesture support
      const tabsList = getByTestId('tabs-list');
      expect(tabsList).toBeOnTheScreen();
    });

    it('maintains performance by only rendering active tab content', () => {
      // Arrange & Act
      const { getByText, queryByText } = render(
        <TabsList initialActiveIndex={1} testID="tabs-list">
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Tab 1 Content</Text>
          </View>
          <View key="tab2" {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Tab 2 Content</Text>
          </View>
          <View key="tab3" {...({ tabLabel: 'Tab 3' } as TabViewProps)}>
            <Text>Tab 3 Content</Text>
          </View>
        </TabsList>,
      );

      // Assert - Only active tab content is rendered
      expect(queryByText('Tab 1 Content')).toBeNull();
      expect(getByText('Tab 2 Content')).toBeOnTheScreen();
      expect(queryByText('Tab 3 Content')).toBeNull();
    });

    it('allows navigation through multiple tabs using ref', async () => {
      // Arrange
      const ref = React.createRef<TabsListRef>();
      const { getByText } = render(
        <TabsList testID="tabs-list" ref={ref} initialActiveIndex={1}>
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Tab 1 Content</Text>
          </View>
          <View key="tab2" {...({ tabLabel: 'Tab 2' } as TabViewProps)}>
            <Text>Tab 2 Content</Text>
          </View>
          <View key="tab3" {...({ tabLabel: 'Tab 3' } as TabViewProps)}>
            <Text>Tab 3 Content</Text>
          </View>
        </TabsList>,
      );

      expect(getByText('Tab 2 Content')).toBeOnTheScreen();

      // Act - Navigate backward to Tab 1
      await act(async () => {
        ref.current?.goToTabIndex(0);
      });

      // Assert
      expect(getByText('Tab 1 Content')).toBeOnTheScreen();
      expect(ref.current?.getCurrentIndex()).toBe(0);

      // Act - Navigate forward to Tab 3
      await act(async () => {
        ref.current?.goToTabIndex(2);
      });

      // Assert
      expect(getByText('Tab 3 Content')).toBeOnTheScreen();
      expect(ref.current?.getCurrentIndex()).toBe(2);
    });
  });

  describe('Edge Cases', () => {
    it('handles non-React element children with default values', () => {
      // Arrange
      const nonReactElementChild = 'Plain text';

      // Act
      const { getByText } = render(
        <TabsList>
          <View key="tab1" {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
            <Text>Tab 1 Content</Text>
          </View>
          {nonReactElementChild as unknown as React.ReactElement}
        </TabsList>,
      );

      // Assert - valid React element child renders; non-React element is handled without crash
      expect(getByText('Tab 1 Content')).toBeOnTheScreen();
    });

    it('uses initialActiveIndex when it points to an enabled tab', () => {
      // Arrange
      const ref = React.createRef<TabsListRef>();
      const tabs = [
        { label: 'Tab 1', content: 'Tab 1 Content' },
        { label: 'Tab 2', content: 'Tab 2 Content' },
        { label: 'Tab 3', content: 'Tab 3 Content' },
      ];

      // Act - initialActiveIndex points to Tab 3 (index 2) which is enabled
      const { getByText } = render(
        <TabsList ref={ref} initialActiveIndex={2}>
          <View key="tab0" {...({ tabLabel: tabs[0].label } as TabViewProps)}>
            <Text>{tabs[0].content}</Text>
          </View>
          <View key="tab1" {...({ tabLabel: tabs[1].label } as TabViewProps)}>
            <Text>{tabs[1].content}</Text>
          </View>
          <View key="tab2" {...({ tabLabel: tabs[2].label } as TabViewProps)}>
            <Text>{tabs[2].content}</Text>
          </View>
        </TabsList>,
      );

      // Assert - Should show the tab at initialActiveIndex
      expect(getByText('Tab 3 Content')).toBeOnTheScreen();
      expect(ref.current?.getCurrentIndex()).toBe(2);
    });
  });

  it('applies tabsListContentClassName to the tab content container', () => {
    // Arrange
    const contentClassName = 'mt-2 flex-1 px-4 bg-muted';

    // Act
    render(
      <TabsList tabsListContentClassName="bg-muted">
        <View {...({ tabLabel: 'Tab 1' } as TabViewProps)}>
          <Text>Tab 1 Content</Text>
        </View>
      </TabsList>,
    );

    // Assert
    expect(
      screen.UNSAFE_getAllByProps({ className: contentClassName }).length,
    ).toBeGreaterThan(0);
  });
});
