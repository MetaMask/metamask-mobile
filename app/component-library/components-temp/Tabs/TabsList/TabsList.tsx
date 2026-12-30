import React, {
  useState,
  useEffect,
  useImperativeHandle,
  forwardRef,
  useCallback,
  useMemo,
  useRef,
} from 'react';

import { Box } from '@metamask/design-system-react-native';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import TabsBar from '../TabsBar';
import { TabsListProps, TabsListRef, TabItem } from './TabsList.types';

/** First tab body still appears within this bound when the thread never goes idle. */
export const TAB_LOAD_FALLBACK_TIMEOUT_MS = 250;

interface IdleCallbackHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/**
 * Waits for an idle turn, and for the fallback timeout, before showing a tab
 * body for the first time. The returned cancel drops both waits so a later
 * tab is the only one that can still load.
 */
const scheduleTabContentLoad = (onLoad: () => void): (() => void) => {
  const idleHost = globalThis as typeof globalThis & IdleCallbackHost;
  let cancelled = false;
  let settled = false;
  let idleHandle: number | null = null;
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  const clearWait = () => {
    if (idleHandle !== null) {
      idleHost.cancelIdleCallback?.(idleHandle);
      idleHandle = null;
    }
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
  };

  const finish = () => {
    if (cancelled || settled) {
      return;
    }
    settled = true;
    clearWait();
    onLoad();
  };

  // Arm the bound first so a synchronous idle callback can clear it.
  timeoutHandle = setTimeout(finish, TAB_LOAD_FALLBACK_TIMEOUT_MS);

  if (typeof idleHost.requestIdleCallback === 'function') {
    idleHandle = idleHost.requestIdleCallback(finish, {
      timeout: TAB_LOAD_FALLBACK_TIMEOUT_MS,
    });
    if (settled && idleHandle !== null) {
      idleHost.cancelIdleCallback?.(idleHandle);
      idleHandle = null;
    }
  }

  return () => {
    if (settled) {
      return;
    }
    cancelled = true;
    clearWait();
  };
};

const TabsList = forwardRef<TabsListRef, TabsListProps>(
  (
    {
      children,
      initialActiveIndex = 0,
      onChangeTab,
      testID,
      tabsBarProps,
      tabsListContentClassName,
      ...boxProps
    },
    ref,
  ) => {
    const tabs: TabItem[] = useMemo(
      () =>
        React.Children.toArray(children)
          .filter((child) => React.isValidElement(child))
          .map((child, index) => {
            const props = (child as React.ReactElement).props as {
              tabLabel?: string;
              isDisabled?: boolean;
              testID?: string;
              endAccessory?: React.ReactNode;
            };
            const tabLabel = props.tabLabel || `Tab ${index + 1}`;
            const isDisabled = props.isDisabled || false;
            return {
              key:
                (child as React.ReactElement).key?.toString() || `tab-${index}`,
              label: tabLabel,
              content: child,
              isDisabled,
              isLoaded: false,
              testID: props.testID,
              endAccessory: props.endAccessory,
            };
          }),
      [children],
    );

    const normalizeTabIndex = useCallback(
      (tabIndex: number) => {
        if (
          tabIndex >= 0 &&
          tabIndex < tabs.length &&
          !tabs[tabIndex]?.isDisabled
        ) {
          return tabIndex;
        }
        const firstEnabled = tabs.findIndex((tab) => !tab.isDisabled);
        return firstEnabled >= 0 ? firstEnabled : -1;
      },
      [tabs],
    );

    const [activeIndex, setActiveIndex] = useState(() =>
      normalizeTabIndex(initialActiveIndex),
    );
    const [loadedTabs, setLoadedTabs] = useState<Set<number>>(new Set());
    const cancelPendingLoadRef = useRef<(() => void) | null>(null);

    useEffect(() => {
      if (
        activeIndex >= 0 &&
        activeIndex < tabs.length &&
        !loadedTabs.has(activeIndex)
      ) {
        const indexToLoad = activeIndex;
        cancelPendingLoadRef.current = scheduleTabContentLoad(() => {
          setLoadedTabs((prev) => {
            if (prev.has(indexToLoad)) {
              return prev;
            }
            const next = new Set(prev);
            next.add(indexToLoad);
            return next;
          });
        });
      }

      return () => {
        cancelPendingLoadRef.current?.();
        cancelPendingLoadRef.current = null;
      };
    }, [activeIndex, tabs.length, loadedTabs]);

    useEffect(() => {
      const currentActiveTabKey =
        activeIndex >= 0 && activeIndex < tabs.length
          ? tabs[activeIndex]?.key
          : undefined;

      let nextIndex = -1;

      if (currentActiveTabKey && tabs.length > 0) {
        const newIndexForCurrentTab = tabs.findIndex(
          (tab) => tab.key === currentActiveTabKey,
        );
        if (
          newIndexForCurrentTab >= 0 &&
          !tabs[newIndexForCurrentTab].isDisabled
        ) {
          nextIndex = newIndexForCurrentTab;
        }
      }

      if (nextIndex === -1) {
        nextIndex = normalizeTabIndex(initialActiveIndex);
      }

      if (nextIndex !== activeIndex) {
        setActiveIndex(nextIndex);
      }
    }, [activeIndex, initialActiveIndex, normalizeTabIndex, tabs]);

    const handleTabPress = useCallback(
      (tabIndex: number) => {
        if (
          tabIndex < 0 ||
          tabIndex >= tabs.length ||
          tabs[tabIndex]?.isDisabled
        ) {
          return;
        }

        const tabChanged = tabIndex !== activeIndex;

        setActiveIndex(tabIndex);

        if (onChangeTab && tabChanged) {
          onChangeTab({
            i: tabIndex,
            ref: tabs[tabIndex]?.content || null,
          });
        }
      },
      [activeIndex, tabs, onChangeTab],
    );

    const goToPreviousTab = useCallback(() => {
      // Iterate backwards to find the next enabled tab
      for (let i = activeIndex - 1; i >= 0; i--) {
        if (!tabs[i]?.isDisabled) {
          handleTabPress(i);
          return;
        }
      }
    }, [activeIndex, tabs, handleTabPress]);

    const goToNextTab = useCallback(() => {
      // Iterate forwards to find the next enabled tab
      for (let i = activeIndex + 1; i < tabs.length; i++) {
        if (!tabs[i]?.isDisabled) {
          handleTabPress(i);
          return;
        }
      }
    }, [activeIndex, tabs, handleTabPress]);

    const swipeGesture = useMemo(
      () =>
        Gesture.Pan()
          .activeOffsetX([-50, 50])
          .failOffsetY([-15, 15])
          .maxPointers(1)
          .onEnd((gestureEvent) => {
            'worklet';
            const { translationX, velocityX } = gestureEvent;

            // Match ScrollView paging behavior with lower thresholds for natural feel
            if (Math.abs(translationX) > 50 || Math.abs(velocityX) > 500) {
              if (translationX > 0) {
                runOnJS(goToPreviousTab)();
              } else if (translationX < 0) {
                runOnJS(goToNextTab)();
              }
            }
          }),
      [goToPreviousTab, goToNextTab],
    );

    useImperativeHandle(
      ref,
      () => ({
        goToTabIndex: (tabIndex: number) => {
          handleTabPress(tabIndex);
        },
        getCurrentIndex: () => activeIndex,
      }),
      [activeIndex, handleTabPress],
    );

    const tabBarPropsComputed = useMemo(
      () => ({
        tabs,
        activeIndex,
        onTabPress: handleTabPress,
        testID: testID ? `${testID}-bar` : undefined,
        ...tabsBarProps,
      }),
      [tabs, activeIndex, handleTabPress, testID, tabsBarProps],
    );

    return (
      <Box className="flex-1" testID={testID} {...boxProps}>
        <TabsBar {...tabBarPropsComputed} />

        <GestureDetector gesture={swipeGesture}>
          <Box
            className={`mt-2 flex-1 px-4 ${tabsListContentClassName || ''}`}
            testID={testID ? `${testID}-content` : undefined}
          >
            {tabs.map((tab, index) => {
              const isActive = index === activeIndex;
              const isLoaded = loadedTabs.has(index);

              if (!isLoaded) return null;

              return (
                <Box
                  key={tab.key}
                  className={isActive ? 'flex-1' : 'hidden'}
                  pointerEvents={!isActive ? 'none' : 'auto'}
                >
                  {tab.content}
                </Box>
              );
            })}
          </Box>
        </GestureDetector>
      </Box>
    );
  },
);

TabsList.displayName = 'TabsList';

export default TabsList;
