import React from 'react';
import {
  act,
  fireEvent,
  render,
  type RenderAPI,
} from '@testing-library/react-native';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  NavigationContext,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import {
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { strings } from '../../../../locales/i18n';
import PullToRefresh, {
  PULL_REFRESH_THRESHOLD,
  PullToRefreshScrollView,
  PullToRefreshTestIds,
} from './index';

const mockUsePullToRefreshFoxKillSwitch = jest.fn(() => false);
jest.mock('./usePullToRefreshFoxKillSwitch', () => ({
  usePullToRefreshFoxKillSwitch: (): boolean =>
    mockUsePullToRefreshFoxKillSwitch(),
}));
import {
  getResistedPullDistance,
  IOS_REFRESH_CONTROL_HEIGHT,
  IOS_RIVE_HEIGHT,
  IOS_RIVE_WIDTH,
  RIVE_HEIGHT,
  RIVE_WIDTH,
} from './pullToRefreshConstants';
import {
  __fireRiveViewError,
  __getRivePropertySetter,
  __resetRiveMocks,
  __setRiveFileError,
  __setRivePropertyAvailability,
} from '../../../__mocks__/rive-app-react-native';
import { getHardwareTier } from '../../../util/deviceCapability';
import { fireImpact, ImpactMoment } from '../../../util/haptics';
import { useNetworkTier } from '../../../hooks/useNetworkTier';

jest.mock('@rive-app/react-native', () => {
  const riveMock = jest.requireActual<
    typeof import('../../../__mocks__/rive-app-react-native')
  >('../../../__mocks__/rive-app-react-native');

  return {
    ...riveMock,
    useRiveFile: (input?: unknown) =>
      input === undefined
        ? {
            riveFile: null,
            isLoading: false,
            error: new Error('No Rive file input provided.'),
          }
        : riveMock.useRiveFile(input),
  };
});

type GestureCallback = (...args: unknown[]) => void;

interface MockGestureStateManager {
  activate: jest.Mock;
  fail: jest.Mock;
}

interface MockPanGesture {
  manualActivation: jest.Mock;
  simultaneousWithExternalGesture: jest.Mock;
  onTouchesDown: jest.Mock;
  onTouchesMove: jest.Mock;
  onUpdate: jest.Mock;
  onEnd: jest.Mock;
  onTouchesUp: jest.Mock;
  onTouchesCancelled: jest.Mock;
  onFinalize: jest.Mock;
}

const mockGestureCallbacks: {
  onTouchesDown?: GestureCallback;
  onTouchesMove?: GestureCallback;
  onUpdate?: GestureCallback;
  onEnd?: GestureCallback;
  onTouchesUp?: GestureCallback;
  onTouchesCancelled?: GestureCallback;
} = {};

const mockPanGesture: MockPanGesture = {
  manualActivation: jest.fn(() => mockPanGesture),
  simultaneousWithExternalGesture: jest.fn(() => mockPanGesture),
  onTouchesDown: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onTouchesDown = callback;
    return mockPanGesture;
  }),
  onTouchesMove: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onTouchesMove = callback;
    return mockPanGesture;
  }),
  onUpdate: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onUpdate = callback;
    return mockPanGesture;
  }),
  onEnd: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onEnd = callback;
    return mockPanGesture;
  }),
  onTouchesUp: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onTouchesUp = callback;
    return mockPanGesture;
  }),
  onTouchesCancelled: jest.fn((callback: GestureCallback) => {
    mockGestureCallbacks.onTouchesCancelled = callback;
    return mockPanGesture;
  }),
  onFinalize: jest.fn(() => mockPanGesture),
};

jest.mock('react-native-gesture-handler', () => ({
  Gesture: {
    Pan: jest.fn(() => mockPanGesture),
    Native: jest.fn(() => ({})),
    Simultaneous: jest.fn((gesture: unknown) => gesture),
  },
  GestureDetector: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.ReactNode => children,
}));

jest.mock('react-native-worklets', () => ({
  scheduleOnRN: jest.fn(
    (callback: (...args: unknown[]) => void, ...args: unknown[]) =>
      queueMicrotask(() => callback(...args)),
  ),
}));

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

jest.mock('../../../util/haptics', () => ({
  fireImpact: jest.fn(),
  ImpactMoment: {
    PullToRefreshEngage: 'pullToRefreshEngage',
    PullToRefresh: 'pullToRefresh',
  },
}));

jest.mock('../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../util/theme');
  return {
    useTheme: (): typeof mockTheme => mockTheme,
  };
});

const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockGetHardwareTier = jest.mocked(getHardwareTier);
const mockFireImpact = jest.mocked(fireImpact);
const mockIsScreenReaderEnabled = jest.spyOn(
  AccessibilityInfo,
  'isScreenReaderEnabled',
);

const createStateManager = (): MockGestureStateManager => ({
  activate: jest.fn(),
  fail: jest.fn(),
});

const createTouchEvent = (
  y: number,
  x = 0,
): { allTouches: { y: number; x: number }[] } => ({
  allTouches: [{ y, x }],
});

const renderPullToRefreshScrollView = (
  props: Partial<React.ComponentProps<typeof PullToRefreshScrollView>> = {},
): RenderAPI =>
  render(
    <PullToRefreshScrollView
      refreshing={false}
      onRefresh={jest.fn()}
      scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
      {...props}
    >
      <View testID="pull-refresh-content" />
    </PullToRefreshScrollView>,
  );

const AnimatedScrollHarness = ({
  onRefresh,
}: {
  onRefresh: () => Promise<void>;
}): React.JSX.Element => {
  const scrollDistance = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollDistance.value = event.contentOffset.y;
  });

  return (
    <PullToRefreshScrollView
      refreshing={false}
      onRefresh={onRefresh}
      scrollY={scrollDistance}
      scrollViewProps={{ testID: 'pull-refresh-scroll-view', onScroll }}
    >
      <View testID="pull-refresh-content" />
    </PullToRefreshScrollView>
  );
};

describe('PullToRefresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetRiveMocks();
    mockUsePullToRefreshFoxKillSwitch.mockReturnValue(false);
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockGetHardwareTier.mockReturnValue('HIGH');
    mockIsScreenReaderEnabled.mockResolvedValue(false);
    mockGestureCallbacks.onTouchesDown = undefined;
    mockGestureCallbacks.onTouchesMove = undefined;
    mockGestureCallbacks.onUpdate = undefined;
    mockGestureCallbacks.onEnd = undefined;
    mockGestureCallbacks.onTouchesUp = undefined;
    mockGestureCallbacks.onTouchesCancelled = undefined;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the Rive animation after binding is ready', () => {
    const { getByTestId } = renderPullToRefreshScrollView();

    expect(getByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();
  });

  it('supports container-agnostic virtualized lists via render prop', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const onRefresh = jest.fn();
      let capturedIsCustomActive = false;

      const { getByTestId } = render(
        <PullToRefresh refreshing={false} onRefresh={onRefresh}>
          {({ scrollProps, refreshControl, isCustomGestureActive }) => {
            capturedIsCustomActive = isCustomGestureActive;
            return (
              <FlatList
                testID="pull-refresh-flat-list"
                data={[{ id: '1' }]}
                keyExtractor={(item) => item.id}
                renderItem={() => <View testID="flat-list-item" />}
                {...scrollProps}
                refreshControl={refreshControl}
              />
            );
          }}
        </PullToRefresh>,
      );

      const flatList = getByTestId('pull-refresh-flat-list');
      expect(capturedIsCustomActive).toBe(true);
      expect(flatList.props.bounces).toBe(false);
      expect(flatList.props.overScrollMode).toBe('never');
      expect(flatList.props.scrollEventThrottle).toBe(16);

      const stateManager = createStateManager();
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD),
          stateManager,
        );
        mockGestureCallbacks.onEnd?.({ translationY: PULL_REFRESH_THRESHOLD });
        await Promise.resolve();
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
    } finally {
      platform.restore();
    }
  });

  it('omits scrollProps.onScroll and reads external scrollY shared value when provided', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      let externalScrollY!: SharedValue<number>;
      let receivedOnScroll: unknown;

      const ExternalScrollHarness = (): React.JSX.Element => {
        const scrollY = useSharedValue(0);
        externalScrollY = scrollY;

        return (
          <PullToRefresh
            refreshing={false}
            onRefresh={jest.fn()}
            scrollY={scrollY}
          >
            {({ scrollProps, refreshControl }) => {
              receivedOnScroll = scrollProps.onScroll;
              return (
                <FlatList
                  testID="external-scroll-list"
                  data={[]}
                  renderItem={() => null}
                  {...scrollProps}
                  refreshControl={refreshControl}
                />
              );
            }}
          </PullToRefresh>
        );
      };

      render(<ExternalScrollHarness />);

      expect(receivedOnScroll).toBeUndefined();

      const scrolledStateManager = createStateManager();
      act(() => {
        externalScrollY.value = 120;
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(0),
          scrolledStateManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          scrolledStateManager,
        );
      });
      expect(scrolledStateManager.activate).not.toHaveBeenCalled();

      const atTopStateManager = createStateManager();
      act(() => {
        externalScrollY.value = 0;
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(0),
          atTopStateManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          atTopStateManager,
        );
      });
      expect(atTopStateManager.activate).toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  it('respects topScrollOffset for scrollables with negative top contentInset', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId } = renderPullToRefreshScrollView({
        topScrollOffset: -120,
      });
      const scrollView = getByTestId('pull-refresh-scroll-view');

      const atRestStateManager = createStateManager();
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(0),
          atRestStateManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          atRestStateManager,
        );
      });
      expect(atRestStateManager.activate).toHaveBeenCalled();

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: -100 } },
      });
      const scrolledDownStateManager = createStateManager();
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(0),
          scrolledDownStateManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          scrolledDownStateManager,
        );
      });
      expect(scrolledDownStateManager.activate).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  it('updates the top scroll baseline when the inset changes after mount', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const onRefresh = jest.fn();
      const { rerender } = renderPullToRefreshScrollView({
        onRefresh,
        topScrollOffset: 0,
      });

      act(() => {
        rerender(
          <PullToRefreshScrollView
            refreshing={false}
            onRefresh={onRefresh}
            topScrollOffset={-120}
            scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
          >
            <View testID="pull-refresh-content" />
          </PullToRefreshScrollView>,
        );
      });

      const stateManager = createStateManager();
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          stateManager,
        );
      });

      expect(stateManager.activate).toHaveBeenCalled();
      expect(stateManager.fail).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  it('unmounts Rive and disables custom gesture when isActive is false', () => {
    const onRefresh = jest.fn();
    const { getByTestId, queryByTestId, rerender } =
      renderPullToRefreshScrollView({
        onRefresh,
        isActive: true,
      });

    expect(getByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          isActive={false}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          isActive
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    expect(getByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();
  });

  it('loads Rive after starting with the animation disabled', () => {
    const onRefresh = jest.fn();
    const { getByTestId, rerender } = renderPullToRefreshScrollView({
      onRefresh,
      isActive: false,
    });

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          isActive
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    expect(getByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();
  });

  it('adds an accessibility action for the custom gesture', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId } = renderPullToRefreshScrollView();

      expect(getByTestId('pull-refresh-scroll-view').props.bounces).toBe(false);
      expect(getByTestId('pull-refresh-scroll-view').props.overScrollMode).toBe(
        'never',
      );
      expect(
        getByTestId('pull-refresh-scroll-view').props.accessibilityActions,
      ).toEqual(expect.arrayContaining([{ name: 'activate' }]));
    } finally {
      platform.restore();
    }
  });

  it.each(['binding', 'inactive'] as const)(
    'preserves iOS bounce while the native control is disabled and Rive is %s',
    (phase) => {
      const platform = jest.replaceProperty(Platform, 'OS', 'ios');
      try {
        if (phase === 'binding') {
          __setRiveFileError(new Error('No Rive file input provided.'));
        }
        const { getByTestId } = renderPullToRefreshScrollView({
          isActive: phase !== 'inactive',
          scrollViewProps: {
            testID: 'pull-refresh-scroll-view',
            bounces: true,
          },
        });

        const scroll = getByTestId('pull-refresh-scroll-view');
        expect(scroll.props.bounces).toBe(true);
        expect(scroll.props.refreshControl.props.onRefresh).toBeUndefined();
      } finally {
        platform.restore();
      }
    },
  );

  it('keeps the Rive animation in a bounded slot below the header inset', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId } = renderPullToRefreshScrollView({
        indicatorTopInset: 72,
        indicatorBottomInset: 16,
      });

      expect(
        StyleSheet.flatten(
          getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
        ),
      ).toEqual(
        expect.objectContaining({
          top: 72,
          height: PULL_REFRESH_THRESHOLD + 16,
          justifyContent: 'center',
          overflow: 'hidden',
        }),
      );
      expect(
        StyleSheet.flatten(getByTestId(PullToRefreshTestIds.RIVE).props.style),
      ).toEqual(
        expect.objectContaining({
          height: RIVE_HEIGHT,
          width: RIVE_WIDTH,
        }),
      );
    } finally {
      platform.restore();
    }
  });

  it('matches the homepage 96px slot height when indicatorBottomInset is 0', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId } = renderPullToRefreshScrollView({
        indicatorTopInset: 0,
        indicatorBottomInset: 0,
      });

      expect(
        StyleSheet.flatten(
          getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
        ),
      ).toEqual(
        expect.objectContaining({
          top: 0,
          height: PULL_REFRESH_THRESHOLD + 16,
        }),
      );
    } finally {
      platform.restore();
    }
  });

  it('commits refresh from the accessibility activate action', async () => {
    const onRefresh = jest.fn();
    const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });

    await act(async () => {
      getByTestId('pull-refresh-scroll-view').props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(true);
  });

  it('allows another custom pull when a void handler never sets refreshing', () => {
    jest.useFakeTimers();
    const onRefresh = jest.fn();
    const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });
    const pull = () => {
      fireEvent(
        getByTestId('pull-refresh-scroll-view'),
        'accessibilityAction',
        {
          nativeEvent: { actionName: 'activate' },
        },
      );
    };

    pull();

    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenLastCalledWith(
      false,
    );

    act(() => jest.runOnlyPendingTimers());
    act(() => jest.runOnlyPendingTimers());
    pull();

    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('ends a committed refresh when its promise settles and the refreshing prop never turned true', async () => {
    // A heavy screen can render over one time slice, so React commits the
    // consumer's `refreshing` true->false updates together: the prop never
    // exposes the transition the gesture lifecycle used to depend on.
    // The app's ES2022 library target does not include Promise.withResolvers.
    let settleRefresh: () => void = () => undefined;
    const onRefresh = jest.fn(
      async () =>
        new Promise<void>((resolve) => {
          settleRefresh = resolve;
        }),
    );
    const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });

    await act(async () => {
      getByTestId('pull-refresh-scroll-view').props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenLastCalledWith(
      true,
    );

    await act(async () => {
      settleRefresh();
      await Promise.resolve();
    });

    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenLastCalledWith(
      false,
    );
    expect(__getRivePropertySetter('pullProgress')).toHaveBeenLastCalledWith(0);
  });

  it('announces the committed outcome when a fast refresh never renders as busy', async () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    function RefreshView() {
      const [updatedAnnouncement, setUpdatedAnnouncement] =
        React.useState<string>();
      return (
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={async () => {
            setUpdatedAnnouncement('Refresh failed');
          }}
          updatedAnnouncement={updatedAnnouncement}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View />
        </PullToRefreshScrollView>
      );
    }
    const { getByTestId } = render(<RefreshView />);

    await act(async () => {
      getByTestId(
        'pull-refresh-scroll-view',
      ).props.refreshControl.props.onRefresh();
    });

    expect(announce.mock.calls).toEqual([
      [strings('common.refreshing')],
      ['Refresh failed'],
    ]);
  });

  it('does not accept a second pull while the first handler is still pending after the prop falls', async () => {
    jest.useFakeTimers();
    let settleRefresh!: () => void;
    const onRefresh = jest.fn(async () => {
      await new Promise<void>((resolve) => {
        settleRefresh = resolve;
      });
    });
    const renderRefresh = (refreshing: boolean) => (
      <PullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={onRefresh}
        scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
      >
        <View />
      </PullToRefreshScrollView>
    );
    const { getByTestId, rerender } = render(renderRefresh(false));
    const pull = () => {
      getByTestId('pull-refresh-scroll-view').props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
    };

    act(pull);
    rerender(renderRefresh(true));
    rerender(renderRefresh(false));
    act(() => jest.runOnlyPendingTimers());
    act(() => jest.runOnlyPendingTimers());
    act(pull);

    expect(onRefresh).toHaveBeenCalledTimes(1);

    await act(async () => settleRefresh());
    act(() => jest.runOnlyPendingTimers());
    act(() => jest.runOnlyPendingTimers());
    act(pull);

    expect(onRefresh).toHaveBeenCalledTimes(2);
    await act(async () => settleRefresh());
  });

  it('does not announce completion when a pending refresh settles after unmount', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    let settleRefresh!: () => void;
    const onRefresh = jest.fn(async () => {
      await new Promise<void>((resolve) => {
        settleRefresh = resolve;
      });
    });
    const { unmount, getByTestId } = renderPullToRefreshScrollView({
      onRefresh,
    });

    act(() => {
      getByTestId('pull-refresh-scroll-view').props.onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
    });
    unmount();
    await act(async () => settleRefresh());

    expect(announce).not.toHaveBeenCalledWith(strings('common.updated'));
  });

  describe('Android pan-gesture pull-to-refresh', () => {
    let platform: ReturnType<typeof jest.replaceProperty>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
    });

    afterEach(() => {
      platform.restore();
    });

    it('writes pull progress during an active gesture', async () => {
      renderPullToRefreshScrollView();

      const stateManager = createStateManager();
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD / 2),
          stateManager,
        );
        mockGestureCallbacks.onUpdate?.({
          translationY: PULL_REFRESH_THRESHOLD / 2,
        });
        await Promise.resolve();
      });

      expect(stateManager.activate).toHaveBeenCalled();
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(50);
    });

    it('commits refresh after a threshold release', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      renderPullToRefreshScrollView({ onRefresh });

      const stateManager = createStateManager();
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD),
          stateManager,
        );
        mockGestureCallbacks.onEnd?.({
          translationY: PULL_REFRESH_THRESHOLD,
        });
        await Promise.resolve();
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(mockFireImpact).toHaveBeenNthCalledWith(
        1,
        ImpactMoment.PullToRefreshEngage,
      );
      expect(mockFireImpact).toHaveBeenNthCalledWith(
        2,
        ImpactMoment.PullToRefresh,
      );
      expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(
        true,
      );
    });

    it('clamps pull progress before writing it to Rive', async () => {
      renderPullToRefreshScrollView();

      const stateManager = createStateManager();
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD * 2),
          stateManager,
        );
        mockGestureCallbacks.onUpdate?.({
          translationY: PULL_REFRESH_THRESHOLD * 2,
        });
        await Promise.resolve();
      });

      expect(__getRivePropertySetter('pullProgress')).toHaveBeenLastCalledWith(
        100,
      );
    });

    it('applies resistance after the pull threshold', () => {
      const translationY = PULL_REFRESH_THRESHOLD * 2;

      expect(getResistedPullDistance(translationY)).toBe(
        PULL_REFRESH_THRESHOLD * 1.2,
      );
    });

    it('resets Rive bindings after a sub-threshold release', async () => {
      const onRefresh = jest.fn();
      renderPullToRefreshScrollView({ onRefresh });

      const stateManager = createStateManager();
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(20),
          stateManager,
        );
        mockGestureCallbacks.onUpdate?.({ translationY: 20 });
        mockGestureCallbacks.onEnd?.({ translationY: 20 });
        await Promise.resolve();
      });

      expect(onRefresh).not.toHaveBeenCalled();
      expect(__getRivePropertySetter('isPulling')).toHaveBeenLastCalledWith(
        false,
      );
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenLastCalledWith(
        0,
      );
    });

    it('does not activate while the scroll view stays below the top', () => {
      const onRefresh = jest.fn();
      const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });
      const scrollView = getByTestId('pull-refresh-scroll-view');
      const stateManager = createStateManager();

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 100 } },
      });
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(PULL_REFRESH_THRESHOLD),
          stateManager,
        );
        mockGestureCallbacks.onEnd?.({ translationY: PULL_REFRESH_THRESHOLD });
      });

      expect(stateManager.activate).not.toHaveBeenCalled();
      expect(onRefresh).not.toHaveBeenCalled();
    });

    it.each(['internal', 'animated'] as const)(
      'continues a single drag into refresh with %s scroll tracking',
      async (scrollTracking) => {
        const onRefresh = jest.fn().mockResolvedValue(undefined);
        const { getByTestId } =
          scrollTracking === 'animated'
            ? render(<AnimatedScrollHarness onRefresh={onRefresh} />)
            : renderPullToRefreshScrollView({ onRefresh });
        const scrollView = getByTestId('pull-refresh-scroll-view');
        const stateManager = createStateManager();

        // Start scrolled partway down the page.
        fireEvent.scroll(scrollView, {
          nativeEvent: { contentOffset: { y: 200 } },
        });
        await act(async () => {
          mockGestureCallbacks.onTouchesDown?.(
            createTouchEvent(0),
            stateManager,
          );
          mockGestureCallbacks.onTouchesMove?.(
            createTouchEvent(150),
            stateManager,
          );
          await Promise.resolve();
        });
        expect(stateManager.activate).not.toHaveBeenCalled();
        expect(stateManager.fail).not.toHaveBeenCalled();

        // Scroll view reaches top during the same drag.
        fireEvent.scroll(scrollView, {
          nativeEvent: { contentOffset: { y: 0 } },
        });
        await act(async () => {
          mockGestureCallbacks.onTouchesMove?.(
            createTouchEvent(220),
            stateManager,
          );
          await Promise.resolve();
        });
        expect(stateManager.activate).toHaveBeenCalledTimes(1);

        // Pre-top travel is subtracted so progress starts at 0.
        await act(async () => {
          mockGestureCallbacks.onUpdate?.({ translationY: 220 });
          await Promise.resolve();
        });
        expect(__getRivePropertySetter('isPulling')).toHaveBeenLastCalledWith(
          true,
        );
        expect(
          __getRivePropertySetter('pullProgress'),
        ).toHaveBeenLastCalledWith(0);

        // Pulling halfway past the activation point yields 50% progress.
        await act(async () => {
          mockGestureCallbacks.onUpdate?.({
            translationY: 220 + PULL_REFRESH_THRESHOLD / 2,
          });
          await Promise.resolve();
        });
        expect(
          __getRivePropertySetter('pullProgress'),
        ).toHaveBeenLastCalledWith(50);

        await act(async () => {
          mockGestureCallbacks.onEnd?.({
            translationY: 220 + PULL_REFRESH_THRESHOLD,
          });
          await Promise.resolve();
        });
        expect(onRefresh).toHaveBeenCalledTimes(1);
      },
    );

    it('activates immediately once a drag from below reaches the top without an extra dead-zone', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });
      const scrollView = getByTestId('pull-refresh-scroll-view');
      const stateManager = createStateManager();

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 20 } },
      });
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(18),
          stateManager,
        );
        await Promise.resolve();
      });
      expect(stateManager.activate).not.toHaveBeenCalled();

      // Reaching top during the drag activates on the first downward frame (deltaY = 2 < PULL_MOVE_ACTIVATION)
      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 0 } },
      });
      await act(async () => {
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(20),
          stateManager,
        );
        await Promise.resolve();
      });
      expect(stateManager.activate).toHaveBeenCalledTimes(1);
    });

    it('does not commit refresh when released shortly after reaching the top', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });
      const scrollView = getByTestId('pull-refresh-scroll-view');
      const stateManager = createStateManager();

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 200 } },
      });
      await act(async () => {
        mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(190),
          stateManager,
        );
        await Promise.resolve();
      });

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 0 } },
      });
      await act(async () => {
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(210),
          stateManager,
        );
        mockGestureCallbacks.onUpdate?.({ translationY: 210 });
        // Only pulled 20px past top (well below PULL_REFRESH_THRESHOLD), even though total translationY is 230
        mockGestureCallbacks.onEnd?.({ translationY: 230 });
        await Promise.resolve();
      });

      expect(stateManager.activate).toHaveBeenCalledTimes(1);
      expect(onRefresh).not.toHaveBeenCalled();
    });

    it('fails the gesture when scrolling deeper down or swiping horizontally while below the top', () => {
      const { getByTestId } = renderPullToRefreshScrollView();
      const scrollView = getByTestId('pull-refresh-scroll-view');

      fireEvent.scroll(scrollView, {
        nativeEvent: { contentOffset: { y: 150 } },
      });

      const scrollDeeperManager = createStateManager();
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(100),
          scrollDeeperManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(80),
          scrollDeeperManager,
        );
      });
      expect(scrollDeeperManager.fail).toHaveBeenCalled();
      expect(scrollDeeperManager.activate).not.toHaveBeenCalled();

      const horizontalSwipeManager = createStateManager();
      act(() => {
        mockGestureCallbacks.onTouchesDown?.(
          createTouchEvent(100, 100),
          horizontalSwipeManager,
        );
        mockGestureCallbacks.onTouchesMove?.(
          createTouchEvent(102, 130),
          horizontalSwipeManager,
        );
      });
      expect(horizontalSwipeManager.fail).toHaveBeenCalled();
      expect(horizontalSwipeManager.activate).not.toHaveBeenCalled();
    });
  });

  it('maps a programmatic refresh to the Rive refresh lifecycle', () => {
    const onRefresh = jest.fn();
    const { getByTestId, rerender } = renderPullToRefreshScrollView({
      onRefresh,
    });
    const props = {
      refreshing: true,
      onRefresh,
      scrollViewProps: { testID: 'pull-refresh-scroll-view' },
      children: <View testID="pull-refresh-content" />,
    };

    act(() => {
      rerender(<PullToRefreshScrollView {...props} />);
    });

    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(true);
    expect(
      getByTestId('pull-refresh-scroll-view').props.accessibilityState,
    ).toEqual(expect.objectContaining({ busy: true }));

    act(() => {
      rerender(<PullToRefreshScrollView {...props} refreshing={false} />);
    });

    expect(__getRivePropertySetter('isRefreshing')).toHaveBeenLastCalledWith(
      false,
    );
    expect(__getRivePropertySetter('pullProgress')).toHaveBeenLastCalledWith(0);
  });

  it('announces programmatic refresh lifecycle changes using default common strings', () => {
    const announceForAccessibility = jest.spyOn(
      AccessibilityInfo,
      'announceForAccessibility',
    );
    const onRefresh = jest.fn();
    const { rerender } = renderPullToRefreshScrollView({ onRefresh });

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    expect(announceForAccessibility).toHaveBeenNthCalledWith(
      1,
      strings('common.refreshing'),
    );
    expect(announceForAccessibility).toHaveBeenNthCalledWith(
      2,
      strings('common.updated'),
    );
  });

  it('supports custom accessibility announcements', () => {
    const announceForAccessibility = jest.spyOn(
      AccessibilityInfo,
      'announceForAccessibility',
    );
    const onRefresh = jest.fn();
    const { rerender } = renderPullToRefreshScrollView({
      onRefresh,
      refreshingAnnouncement: 'Updating feed',
      updatedAnnouncement: 'Feed updated',
    });

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing
          onRefresh={onRefresh}
          refreshingAnnouncement="Updating feed"
          updatedAnnouncement="Feed updated"
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          refreshingAnnouncement="Updating feed"
          updatedAnnouncement="Feed updated"
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });

    expect(announceForAccessibility).toHaveBeenNthCalledWith(
      1,
      'Updating feed',
    );
    expect(announceForAccessibility).toHaveBeenNthCalledWith(2, 'Feed updated');
  });

  it('does not let a previous outro timer unlock a newer refresh', () => {
    jest.useFakeTimers();
    const onRefresh = jest.fn();
    const { getByTestId, rerender } = renderPullToRefreshScrollView({
      onRefresh,
    });
    const stateManager = createStateManager();

    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });
    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });
    act(() => {
      jest.advanceTimersByTime(500);
    });
    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    act(() => {
      rerender(
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={onRefresh}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View testID="pull-refresh-content" />
        </PullToRefreshScrollView>,
      );
    });
    act(() => {
      jest.advanceTimersByTime(100);
    });
    act(() => {
      mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
    });

    expect(stateManager.fail).toHaveBeenCalled();
  });

  it('invokes onRefresh synchronously from the native refresh fallback', () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');
    const onRefresh = jest.fn();
    const { getByTestId } = renderPullToRefreshScrollView({
      onRefresh,
    });
    const refreshControl = getByTestId('pull-refresh-scroll-view').props
      .refreshControl;

    act(() => {
      refreshControl.props.onRefresh();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(mockFireImpact).toHaveBeenCalledTimes(1);
    expect(mockFireImpact).toHaveBeenCalledWith(ImpactMoment.PullToRefresh);
  });

  it('announces one lifecycle for a native void handler that controls refreshing', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const onRefresh = jest.fn();
    const content = (refreshing: boolean) => (
      <PullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={onRefresh}
        scrollViewProps={{ testID: 'pull-refresh-scroll-view', bounces: true }}
      >
        <View />
      </PullToRefreshScrollView>
    );
    const { getByTestId, rerender } = render(content(false));
    onRefresh.mockImplementation(() => rerender(content(true)));
    const scroll = getByTestId('pull-refresh-scroll-view');

    act(() => {
      scroll.props.refreshControl.props.onRefresh();
    });

    expect(scroll.props.bounces).toBe(true);
    expect(announce.mock.calls).toEqual([[strings('common.refreshing')]]);

    rerender(content(false));

    expect(announce.mock.calls).toEqual([
      [strings('common.refreshing')],
      [strings('common.updated')],
    ]);
  });

  it('catches synchronous errors from the native refresh fallback', async () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');
    const onRefresh = jest.fn(() => {
      throw new Error('refresh failed');
    });
    const { getByTestId } = renderPullToRefreshScrollView({
      onRefresh,
    });
    const refreshControl = getByTestId('pull-refresh-scroll-view').props
      .refreshControl;

    await act(async () => {
      refreshControl.props.onRefresh();
      await Promise.resolve();
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('falls back to the native refresh control when Rive reports an error', () => {
    const { getByTestId, queryByTestId } = renderPullToRefreshScrollView();

    act(() => {
      __fireRiveViewError({ message: 'invalid state machine', type: 4 });
    });

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();
    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props.testID,
    ).toBe(PullToRefreshTestIds.FALLBACK);

    const stateManager = createStateManager();
    act(() => {
      mockGestureCallbacks.onTouchesDown?.(createTouchEvent(0), stateManager);
    });
    expect(stateManager.fail).toHaveBeenCalled();
  });

  it('uses the native refresh control when a Rive property is unavailable', () => {
    __setRivePropertyAvailability('pullProgress', false);

    const { getByTestId, queryByTestId } = renderPullToRefreshScrollView({
      indicatorTopInset: 120,
      refreshControlTopInset: 0,
    });

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).not.toBeOnTheScreen();
    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props,
    ).toEqual(
      expect.objectContaining({
        progressViewOffset: 0,
        testID: PullToRefreshTestIds.FALLBACK,
      }),
    );
  });

  it('uses the native refresh control for screen reader users', async () => {
    mockIsScreenReaderEnabled.mockResolvedValue(true);

    const { getByTestId, queryByTestId } = renderPullToRefreshScrollView();

    await act(async () => {
      await Promise.resolve();
    });

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).not.toBeOnTheScreen();
    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props.testID,
    ).toBe(PullToRefreshTestIds.FALLBACK);
  });

  it('falls back on low hardware with a slow cellular connection', () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');

    const { getByTestId, queryByTestId } = renderPullToRefreshScrollView();

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();
    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props.testID,
    ).toBe(PullToRefreshTestIds.FALLBACK);
  });

  it('provides a stable renderScrollComponent linked with the pull gesture on iOS', () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'ios',
    });

    try {
      const renderers: unknown[] = [];
      const scrollRef = React.createRef<ScrollView>();

      const { getByTestId, rerender } = render(
        <PullToRefresh refreshing={false} onRefresh={jest.fn()}>
          {({ scrollProps, renderScrollComponent }) => {
            renderers.push(renderScrollComponent);
            return (
              renderScrollComponent?.({
                ...scrollProps,
                ref: scrollRef,
                testID: 'custom-scroll-component',
              }) ?? null
            );
          }}
        </PullToRefresh>,
      );

      rerender(
        <PullToRefresh refreshing onRefresh={jest.fn()}>
          {({ scrollProps, renderScrollComponent }) => {
            renderers.push(renderScrollComponent);
            return (
              renderScrollComponent?.({
                ...scrollProps,
                ref: scrollRef,
                testID: 'custom-scroll-component',
              }) ?? null
            );
          }}
        </PullToRefresh>,
      );

      expect(getByTestId('custom-scroll-component')).toBeTruthy();
      expect(scrollRef.current).not.toBeNull();
      expect(typeof renderers[0]).toBe('function');
      expect(renderers[0]).toBe(renderers[1]);
      expect(
        mockPanGesture.simultaneousWithExternalGesture,
      ).toHaveBeenCalledWith(expect.any(Object));
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: originalOS,
      });
    }
  });

  it('provides renderScrollComponent while omitting outer Gesture.Native on Android', () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    try {
      const { Gesture } = jest.requireMock('react-native-gesture-handler');
      Gesture.Simultaneous.mockClear();
      let receivedRenderer: unknown = 'unset';

      render(
        <PullToRefresh refreshing={false} onRefresh={jest.fn()}>
          {({ renderScrollComponent }) => {
            receivedRenderer = renderScrollComponent;
            return <View testID="android-list" />;
          }}
        </PullToRefresh>,
      );

      expect(typeof receivedRenderer).toBe('function');
      expect(Gesture.Simultaneous).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: originalOS,
      });
    }
  });

  it('falls back to native RefreshControl when pullToRefreshFoxKillSwitch is active', () => {
    mockUsePullToRefreshFoxKillSwitch.mockReturnValue(true);
    const onScroll = jest.fn();

    const { getByTestId, queryByTestId } = render(
      <PullToRefresh
        refreshing={false}
        onRefresh={jest.fn()}
        onScroll={onScroll}
      >
        {({ scrollProps, refreshControl, renderScrollComponent }) =>
          renderScrollComponent({
            testID: 'pull-refresh-scroll-view',
            refreshControl,
            ...scrollProps,
          })
        }
      </PullToRefresh>,
    );

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();
    const scrollView = getByTestId('pull-refresh-scroll-view');
    expect(scrollView.props.refreshControl.props.testID).toBe(
      PullToRefreshTestIds.FALLBACK,
    );
    expect(scrollView.props.onScroll).toBe(onScroll);
    expect(scrollView.props.scrollEventThrottle).toBe(16);
  });

  it('unmounts Rive when the hosting navigation screen blurs and remounts on focus', () => {
    const listeners: Record<string, () => void> = {};
    const mockNavigation = {
      isFocused: jest.fn(() => true),
      addListener: jest.fn((event: string, callback: () => void) => {
        listeners[event] = callback;
        return () => {
          delete listeners[event];
        };
      }),
    } as unknown as NavigationProp<ParamListBase>;

    const { queryByTestId } = render(
      <NavigationContext.Provider value={mockNavigation}>
        <PullToRefreshScrollView
          refreshing={false}
          onRefresh={jest.fn()}
          scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
        >
          <View />
        </PullToRefreshScrollView>
      </NavigationContext.Provider>,
    );

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();

    act(() => {
      listeners.blur?.();
    });
    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();

    act(() => {
      listeners.focus?.();
    });
    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();
  });

  it('preserves mounted content when changing between Rive and the native fallback', () => {
    const mounted = jest.fn();
    const unmounted = jest.fn();
    const Content = () => {
      React.useEffect(() => {
        mounted();
        return () => unmounted();
      }, []);
      return <View />;
    };
    const onRefresh = jest.fn();
    const tree = () => (
      <PullToRefreshScrollView
        refreshing={false}
        onRefresh={onRefresh}
        scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
      >
        <Content />
      </PullToRefreshScrollView>
    );
    const { getByTestId, rerender } = render(tree());

    mockUseNetworkTier.mockReturnValue('NONE');
    rerender(tree());
    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props
        .enabled,
    ).toBe(true);
    mockUseNetworkTier.mockReturnValue('WIFI');
    rerender(tree());

    expect(getByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });

  it('keeps the Rive file loaded while the animation is inactive so focus does not await a re-parse', () => {
    // Regression: gating the Rive file on `enabled` tore the parsed file down on
    // blur, so returning to the screen had to await an async re-parse before the
    // indicator could mount. That async gap surfaced as a ~1s jump on 8.24.0.
    // Only the RiveView may be gated, never the file input.
    const riveModule = jest.requireMock<{
      useRiveFile: (input?: unknown) => unknown;
    }>('@rive-app/react-native');
    const originalUseRiveFile = riveModule.useRiveFile;
    const riveFileInputs: unknown[] = [];
    riveModule.useRiveFile = (input?: unknown) => {
      riveFileInputs.push(input);
      return originalUseRiveFile(input);
    };

    try {
      const { rerender } = renderPullToRefreshScrollView({
        onRefresh: jest.fn(),
        isActive: false,
      });

      act(() => {
        rerender(
          <PullToRefreshScrollView
            refreshing={false}
            onRefresh={jest.fn()}
            isActive
            scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
          >
            <View testID="pull-refresh-content" />
          </PullToRefreshScrollView>,
        );
      });

      expect(riveFileInputs.length).toBeGreaterThan(0);
      expect(riveFileInputs.every((input) => input !== undefined)).toBe(true);
    } finally {
      riveModule.useRiveFile = originalUseRiveFile;
    }
  });

  describe('iOS native-bounce pull-to-refresh', () => {
    let platform: ReturnType<typeof jest.replaceProperty>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
    });

    afterEach(() => {
      platform.restore();
    });

    it('preserves native bounces on iOS when the custom Rive gesture is active', () => {
      const { getByTestId } = renderPullToRefreshScrollView({
        scrollViewProps: {
          testID: 'pull-refresh-scroll-view',
          bounces: true,
        },
      });

      expect(getByTestId('pull-refresh-scroll-view').props.bounces).toBe(true);
    });

    it('aligns the indicator slot height with UIRefreshControl plus bottom inset on iOS', () => {
      const { getByTestId } = renderPullToRefreshScrollView({
        indicatorTopInset: 72,
        indicatorBottomInset: 16,
      });

      expect(
        StyleSheet.flatten(
          getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
        ),
      ).toEqual(
        expect.objectContaining({
          top: 72,
          height: IOS_REFRESH_CONTROL_HEIGHT + 16,
        }),
      );
      expect(
        StyleSheet.flatten(getByTestId(PullToRefreshTestIds.RIVE).props.style),
      ).toEqual(
        expect.objectContaining({
          height: IOS_RIVE_HEIGHT,
          width: IOS_RIVE_WIDTH,
        }),
      );
    });

    it('drives Rive progress from negative scrollY overscroll and commits via transparent RefreshControl', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      let scrollY!: SharedValue<number>;
      const Harness = (): React.JSX.Element => {
        const value = useSharedValue(-20);
        scrollY = value;
        return (
          <PullToRefreshScrollView
            refreshing={false}
            onRefresh={onRefresh}
            topScrollOffset={-20}
            scrollY={value}
            scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
          >
            <View testID="pull-refresh-content" />
          </PullToRefreshScrollView>
        );
      };
      const { getByTestId } = render(<Harness />);
      const scrollView = getByTestId('pull-refresh-scroll-view');

      expect(scrollView.props.refreshControl.props.enabled).toBe(true);
      expect(scrollView.props.refreshControl.props.tintColor).toBe(
        'transparent',
      );
      expect(scrollView.props.refreshControl.props.testID).toBeUndefined();

      await act(async () => {
        // Momentum overscroll while not dragging must not start pulling.
        scrollY.value = -60;
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('isPulling')).not.toHaveBeenCalled();

      await act(async () => {
        // Native bounce settles back to resting topScrollOffset before user pulls.
        scrollY.value = -20;
        await Promise.resolve();
      });

      await act(async () => {
        fireEvent(scrollView, 'scrollBeginDrag');
        scrollY.value = -60;
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(50);

      await act(async () => {
        scrollY.value = -20 - PULL_REFRESH_THRESHOLD;
        await Promise.resolve();
      });
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PullToRefreshEngage);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(100);

      await act(async () => {
        scrollView.props.refreshControl.props.onRefresh();
        fireEvent(scrollView, 'scrollEndDrag');
        await Promise.resolve();
      });
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(
        true,
      );
    });

    it('resets Rive bindings when iOS drag ends below threshold', async () => {
      const onRefresh = jest.fn();
      let scrollY!: SharedValue<number>;
      const Harness = (): React.JSX.Element => {
        const value = useSharedValue(0);
        scrollY = value;
        return (
          <PullToRefreshScrollView
            refreshing={false}
            onRefresh={onRefresh}
            scrollY={value}
            scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
          >
            <View testID="pull-refresh-content" />
          </PullToRefreshScrollView>
        );
      };
      const { getByTestId } = render(<Harness />);
      const scrollView = getByTestId('pull-refresh-scroll-view');

      await act(async () => {
        fireEvent(scrollView, 'scrollBeginDrag');
        scrollY.value = -40;
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);

      await act(async () => {
        fireEvent(scrollView, 'scrollEndDrag');
        await Promise.resolve();
      });
      expect(onRefresh).not.toHaveBeenCalled();
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(false);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(0);
    });

    it('commits refresh on iOS scrollEndDrag when pullProgress reaches 100% before RefreshControl fires', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      let scrollY!: SharedValue<number>;
      const Harness = (): React.JSX.Element => {
        const value = useSharedValue(0);
        scrollY = value;
        return (
          <PullToRefreshScrollView
            refreshing={false}
            onRefresh={onRefresh}
            scrollY={value}
            scrollViewProps={{ testID: 'pull-refresh-scroll-view' }}
          >
            <View testID="pull-refresh-content" />
          </PullToRefreshScrollView>
        );
      };
      const { getByTestId } = render(<Harness />);
      const scrollView = getByTestId('pull-refresh-scroll-view');

      await act(async () => {
        fireEvent(scrollView, 'scrollBeginDrag');
        scrollY.value = -PULL_REFRESH_THRESHOLD;
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(100);

      await act(async () => {
        fireEvent(scrollView, 'scrollEndDrag');
        await Promise.resolve();
      });
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(
        true,
      );
    });
  });
});
