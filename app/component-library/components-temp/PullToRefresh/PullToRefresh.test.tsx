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
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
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
  getRefreshHoldDistance,
  getResistedPullDistance,
  REFRESH_OUTRO_LEAD_IN_DURATION_MS,
  RIVE_HEIGHT,
  RIVE_WIDTH,
} from './pullToRefreshConstants';
import FoxRefreshControl from './specs/FoxRefreshControlNativeComponent';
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
      expect(flatList.props.bounces).toBeUndefined();
      expect(flatList.props.overScrollMode).toBeUndefined();
      expect(flatList.props.nestedScrollEnabled).toBe(true);

      const foxControl = getByTestId('pull-refresh-flat-list').parent?.parent;
      expect(foxControl).toBeTruthy();

      await act(async () => {
        fireEvent(flatList.parent?.parent as never, 'refresh', {});
        await Promise.resolve();
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
    } finally {
      platform.restore();
    }
  });

  it('omits scrollProps.onScroll when external scrollY shared value is provided', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      let receivedOnScroll: unknown;

      const ExternalScrollHarness = (): React.JSX.Element => {
        const scrollY = useSharedValue(0);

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

  it('adds an accessibility action for the custom gesture while preserving overscroll', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId } = renderPullToRefreshScrollView({
        scrollViewProps: {
          testID: 'pull-refresh-scroll-view',
          overScrollMode: 'always',
        },
      });

      expect(getByTestId('pull-refresh-scroll-view').props.overScrollMode).toBe(
        'always',
      );
      expect(
        getByTestId('pull-refresh-scroll-view').props.nestedScrollEnabled,
      ).toBe(true);
      expect(
        getByTestId('pull-refresh-scroll-view').props.accessibilityActions,
      ).toEqual(expect.arrayContaining([{ name: 'activate' }]));
    } finally {
      platform.restore();
    }
  });

  it.each(['binding', 'inactive'] as const)(
    'preserves iOS bounce and disables FoxRefreshControl while Rive is %s',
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
        expect(scroll.props.refreshControl.props.enabled).toBe(false);
      } finally {
        platform.restore();
      }
    },
  );

  it('keeps the Rive animation in a bounded slot matching the hold distance', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { getByTestId, UNSAFE_getByType } = renderPullToRefreshScrollView({
        indicatorTopInset: 72,
        indicatorBottomInset: 16,
      });

      const foxControl = UNSAFE_getByType(FoxRefreshControl);
      expect(foxControl.props.indicatorTopInset).toBe(72);
      expect(foxControl.props.holdHeight).toBe(getRefreshHoldDistance(16));
      expect(
        StyleSheet.flatten(
          getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
        ),
      ).toEqual(
        expect.objectContaining({
          height: getRefreshHoldDistance(16),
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

  describe('Android native Fabric FoxRefreshControl', () => {
    let platform: ReturnType<typeof jest.replaceProperty>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
    });

    afterEach(() => {
      platform.restore();
    });

    it('writes pull progress during an active native pull', async () => {
      const { UNSAFE_getByType } = renderPullToRefreshScrollView();
      const foxControl = UNSAFE_getByType(FoxRefreshControl);

      await act(async () => {
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'pulling' },
        });
        foxControl.props.onPullProgress({
          nativeEvent: {
            progress: 50,
            distance: PULL_REFRESH_THRESHOLD / 2,
            isPulling: true,
          },
        });
        await Promise.resolve();
      });

      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(50);
    });

    it('commits refresh and fires haptics on threshold and native refresh event', async () => {
      const onRefresh = jest.fn().mockResolvedValue(undefined);
      const { UNSAFE_getByType } = renderPullToRefreshScrollView({ onRefresh });
      const foxControl = UNSAFE_getByType(FoxRefreshControl);

      await act(async () => {
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'pulling' },
        });
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'threshold' },
        });
        foxControl.props.onRefresh({ nativeEvent: {} });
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
      const { UNSAFE_getByType } = renderPullToRefreshScrollView();
      const foxControl = UNSAFE_getByType(FoxRefreshControl);

      await act(async () => {
        foxControl.props.onPullProgress({
          nativeEvent: {
            progress: 140,
            distance: PULL_REFRESH_THRESHOLD * 2,
            isPulling: true,
          },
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

    it('resets Rive bindings when native pull is cancelled', async () => {
      const onRefresh = jest.fn();
      const { UNSAFE_getByType } = renderPullToRefreshScrollView({ onRefresh });
      const foxControl = UNSAFE_getByType(FoxRefreshControl);

      await act(async () => {
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'pulling' },
        });
        foxControl.props.onPullProgress({
          nativeEvent: { progress: 25, distance: 20, isPulling: true },
        });
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'cancelled' },
        });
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

    expect(
      getByTestId('pull-refresh-scroll-view').props.refreshControl.props
        .enabled,
    ).toBe(false);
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

  it('falls back to native RefreshControl and omits Rive when pullToRefreshFoxKillSwitch is active', () => {
    mockUsePullToRefreshFoxKillSwitch.mockReturnValue(true);

    const { getByTestId, queryByTestId } = render(
      <PullToRefresh refreshing={false} onRefresh={jest.fn()}>
        {({ scrollProps, refreshControl, renderScrollComponent }) =>
          renderScrollComponent({
            testID: 'pull-refresh-scroll-view',
            refreshControl,
            ...scrollProps,
          })
        }
      </PullToRefresh>,
    );

    const scrollView = getByTestId('pull-refresh-scroll-view');

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).not.toBeOnTheScreen();
    expect(scrollView.props.refreshControl.props.testID).toBe(
      PullToRefreshTestIds.FALLBACK,
    );
  });

  it('forwards caller onScroll when pullToRefreshFoxKillSwitch is active even with externalScrollY', () => {
    mockUsePullToRefreshFoxKillSwitch.mockReturnValue(true);
    const onScroll = jest.fn();
    const externalScrollY = { value: 0 } as SharedValue<number>;

    const { getByTestId } = render(
      <PullToRefresh
        refreshing={false}
        onRefresh={jest.fn()}
        onScroll={onScroll}
        scrollY={externalScrollY}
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

    const scrollView = getByTestId('pull-refresh-scroll-view');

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

  describe('iOS native Fabric FoxRefreshControl', () => {
    let platform: ReturnType<typeof jest.replaceProperty>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
    });

    afterEach(() => {
      platform.restore();
    });

    it('preserves native bounces on iOS when FoxRefreshControl is active', () => {
      const { getByTestId } = renderPullToRefreshScrollView({
        scrollViewProps: {
          testID: 'pull-refresh-scroll-view',
          bounces: true,
        },
      });

      expect(getByTestId('pull-refresh-scroll-view').props.bounces).toBe(true);
    });

    it('passes holdHeight and indicatorTopInset to FoxRefreshControl on iOS', () => {
      const { getByTestId } = renderPullToRefreshScrollView({
        indicatorTopInset: 72,
        refreshControlTopInset: 48,
        indicatorBottomInset: 16,
      });

      const foxControl = getByTestId('pull-refresh-scroll-view').props
        .refreshControl;
      expect(foxControl.type).toBe(FoxRefreshControl);
      expect(foxControl.props.holdHeight).toBe(getRefreshHoldDistance(16));
      expect(foxControl.props.indicatorTopInset).toBe(48);
      expect(foxControl.props.pullThreshold).toBe(PULL_REFRESH_THRESHOLD);
    });

    it('drives Rive progress, haptics, commit, and outro retraction via FoxRefreshControl on iOS', async () => {
      jest.useFakeTimers();
      const onRefresh = jest.fn();
      const { getByTestId, rerender } = renderPullToRefreshScrollView({
        onRefresh,
      });
      const getFoxControl = () =>
        getByTestId('pull-refresh-scroll-view').props.refreshControl;

      expect(getFoxControl().props.enabled).toBe(true);
      expect(getFoxControl().props.refreshing).toBe(false);

      await act(async () => {
        getFoxControl().props.onPullStateChange({
          nativeEvent: { state: 'pulling' },
        });
        getFoxControl().props.onPullProgress({
          nativeEvent: {
            progress: 50,
            distance: PULL_REFRESH_THRESHOLD / 2,
            isPulling: true,
          },
        });
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);
      expect(__getRivePropertySetter('pullProgress')).toHaveBeenCalledWith(50);

      await act(async () => {
        getFoxControl().props.onPullStateChange({
          nativeEvent: { state: 'threshold' },
        });
        getFoxControl().props.onPullProgress({
          nativeEvent: {
            progress: 100,
            distance: PULL_REFRESH_THRESHOLD,
            isPulling: true,
          },
        });
        await Promise.resolve();
      });
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PullToRefreshEngage);

      await act(async () => {
        getFoxControl().props.onRefresh({ nativeEvent: {} });
        await Promise.resolve();
      });
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(__getRivePropertySetter('isRefreshing')).toHaveBeenCalledWith(
        true,
      );

      // Caller sets refreshing=true, then finishes (refreshing=false).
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

      // Rive starts outro immediately while native holds open during lead-in.
      expect(__getRivePropertySetter('isRefreshing')).toHaveBeenLastCalledWith(
        false,
      );
      expect(getFoxControl().props.refreshing).toBe(true);
      expect(getFoxControl().props.enabled).toBe(false);

      // After lead-in, native releases hold inset to retract in one spring.
      act(() => {
        jest.advanceTimersByTime(REFRESH_OUTRO_LEAD_IN_DURATION_MS);
      });
      expect(getFoxControl().props.refreshing).toBe(false);
      expect(getFoxControl().props.enabled).toBe(false);

      // Native emits idle once retraction finishes, unlocking immediately.
      act(() => {
        getFoxControl().props.onPullStateChange({
          nativeEvent: { state: 'idle' },
        });
      });
      expect(getFoxControl().props.enabled).toBe(true);
    });

    it('resets Rive bindings when iOS pull is cancelled below threshold', async () => {
      const onRefresh = jest.fn();
      const { getByTestId } = renderPullToRefreshScrollView({ onRefresh });
      const foxControl = getByTestId('pull-refresh-scroll-view').props
        .refreshControl;

      await act(async () => {
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'pulling' },
        });
        foxControl.props.onPullProgress({
          nativeEvent: { progress: 40, distance: 32, isPulling: true },
        });
        await Promise.resolve();
      });
      expect(__getRivePropertySetter('isPulling')).toHaveBeenCalledWith(true);

      await act(async () => {
        foxControl.props.onPullStateChange({
          nativeEvent: { state: 'cancelled' },
        });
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
  });
});
