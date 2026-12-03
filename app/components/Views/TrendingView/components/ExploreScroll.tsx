import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
} from 'react';
import {
  RefreshControl,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useTheme } from '../../../../util/theme';
import { useFloatingTabBarInset } from '../../../../component-library/components/Navigation/TabBarFloating';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import useIsNativeTabBar from '../../../Nav/Main/HomeTabs/useIsNativeTabBar';
// LOCAL-DUO
import {
  HorizontalSafeAreaPaddedProvider,
  useHorizontalSafeAreaPadding,
} from '../../../../util/prototypes/horizontalSafeArea';
import { useExploreDuoTabScroll } from '../duoTabScroll';

export interface ExploreViewportBounds {
  screenY: number;
  height: number;
}

type ExploreScrollSubscriber = (viewportBounds: ExploreViewportBounds) => void;

interface ExploreScrollContextValue {
  isAvailable: boolean;
  subscribeToScroll: (callback: ExploreScrollSubscriber) => () => void;
  measureViewport: (
    callback: (viewportBounds: ExploreViewportBounds) => void,
  ) => void;
}

const ExploreScrollContext = createContext<ExploreScrollContextValue>({
  isAvailable: false,
  subscribeToScroll: () => () => undefined,
  measureViewport: () => undefined,
});

export const useExploreScrollContext = () => useContext(ExploreScrollContext);

interface ExploreScrollProps {
  refreshing: boolean;
  onRefresh: () => void;
  testID?: string;
  children: React.ReactNode;
}

/**
 * Vertical ScrollView wrapper for an Explore tab body. Owns top/bottom padding and
 * pull-to-refresh wiring; horizontal inset is owned by section headers/content.
 */
const ExploreScroll: React.FC<ExploreScrollProps> = ({
  refreshing,
  onRefresh,
  testID,
  children,
}) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const floatingTabBarInset = useFloatingTabBarInset();
  // LOCAL-DUO: rows stop at the side safe margins; carousels bleed back out.
  const horizontalSafeAreaPadding = useHorizontalSafeAreaPadding();
  // LOCAL-DUO: room for the native bar and tab switcher, and report scroll.
  const duoTabScroll = useExploreDuoTabScroll();
  const isNativeTabBar = useIsNativeTabBar();
  const { bottom: bottomSafeAreaInset } = useSafeAreaInsets();
  // Inside a native tab the bottom inset already includes the tab bar (and
  // drops it when UIKit moves the bar into the side rail).
  const bottomBarInset = isNativeTabBar
    ? bottomSafeAreaInset
    : floatingTabBarInset;
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollSubscribersRef = useRef(new Set<ExploreScrollSubscriber>());

  const subscribeToScroll = useCallback((callback: ExploreScrollSubscriber) => {
    scrollSubscribersRef.current.add(callback);

    return () => {
      scrollSubscribersRef.current.delete(callback);
    };
  }, []);

  const measureViewport = useCallback(
    (callback: (viewportBounds: ExploreViewportBounds) => void) => {
      const scrollView = scrollViewRef.current as unknown as View | null;
      scrollView?.measureInWindow(
        (_x: number, y: number, _width: number, height: number) => {
          callback({ screenY: y, height });
        },
      );
    },
    [],
  );

  const notifyScrollSubscribers = useCallback(() => {
    measureViewport((viewportBounds) => {
      scrollSubscribersRef.current.forEach((callback) =>
        callback(viewportBounds),
      );
    });
  }, [measureViewport]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      duoTabScroll?.onScrollY(event.nativeEvent.contentOffset.y);
      notifyScrollSubscribers();
    },
    [duoTabScroll, notifyScrollSubscribers],
  );

  const handleLayout = useCallback(() => {
    notifyScrollSubscribers();
  }, [notifyScrollSubscribers]);

  const contextValue = useMemo(
    () => ({
      isAvailable: true,
      subscribeToScroll,
      measureViewport,
    }),
    [measureViewport, subscribeToScroll],
  );

  return (
    <ExploreScrollContext.Provider value={contextValue}>
      <ScrollView
        ref={scrollViewRef}
        testID={testID}
        style={tw.style(duoTabScroll ? 'flex-1' : 'flex-1 pt-3')}
        contentContainerStyle={[
          tw.style(`pb-[${16 + bottomBarInset}px]`),
          horizontalSafeAreaPadding,
          duoTabScroll ? { paddingTop: duoTabScroll.topInset } : undefined,
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={duoTabScroll ? 16 : 50}
        onLayout={handleLayout}
        onScroll={handleScroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.icon.default}
            colors={[colors.primary.default]}
          />
        }
      >
        <HorizontalSafeAreaPaddedProvider>
          {children}
        </HorizontalSafeAreaPaddedProvider>
      </ScrollView>
    </ExploreScrollContext.Provider>
  );
};

export default ExploreScroll;
