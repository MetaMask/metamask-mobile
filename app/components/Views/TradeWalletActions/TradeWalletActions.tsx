import {
  useNavigation,
  useFocusEffect,
  type NavigationProp,
} from '@react-navigation/native';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  Image,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeOutDown,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type EntryOrExitLayoutType,
} from 'react-native-reanimated';
import { useTheme } from '../../../util/theme';
import { useParams } from '../../../util/navigation/navUtils';

import {
  ActionListItem,
  BadgeStatus,
  BadgeStatusSize,
  BadgeStatusStatus,
  FontWeight,
  IconColor,
  IconName,
  Tag,
  TagSeverity,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletActionsBottomSheetSelectorsIDs } from '../WalletActions/WalletActionsBottomSheet.testIds';
import { strings } from '../../../../locales/i18n';
import { AnimationDuration } from '../../../component-library/constants/animation.constants';
import {
  BLUR_INTENSITY,
  useBlurMaterial,
} from '../../../component-library/hooks/useBlurMaterial';
import { useLiquidGlass } from '../../../component-library/hooks/useLiquidGlass';
import {
  TAB_BAR_FLOATING_HEIGHT,
  TRADE_TRAY_GLASS_BORDER_OPACITY,
  TRADE_TRAY_GLASS_FILL_OPACITY,
  TRADE_TRAY_GLASS_RADIUS,
} from '../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.constants';
import { getTabBarFloatingBottomPadding } from '../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.utils';
import { selectNativeTabBarEnabled } from '../../../selectors/featureFlagController/nativeTabBar';
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog. */
import { useHomeNavBarConfig } from '../Homepage/hooks/useHomeNavBarConfig';
/* eslint-enable import-x/no-restricted-paths */
import Routes from '../../../constants/navigation/Routes';
import AppConstants from '../../../core/AppConstants';
import { selectIsSwapsEnabled } from '../../../core/redux/slices/bridge';
import { RootState } from '../../../reducers';
import { selectCanSignTransactions } from '../../../selectors/accountsController';
import { colorWithOpacity } from '../../../util/colors';
import {
  SwapBridgeNavigationLocation,
  useSwapBridgeNavigation,
} from '../../UI/Bridge/hooks/useSwapBridgeNavigation';
import { selectPerpsEnabledFlag } from '../../UI/Perps';
import { selectPerpsProModeEnabledFlag } from '../../UI/Perps/selectors/featureFlags';
import { usePerpsHeaderEntryNavigation } from '../../UI/Perps/hooks/usePerpsHeaderEntryNavigation';
import { toPerpsNavigatorScreenParams } from '../../UI/Perps/utils/perpsModeSwitch';
import { openPerpsModeSelection } from '../../UI/Perps/utils/openPerpsModeSelection';
import { hasCompletedPerpsModeSelection } from '../../UI/Perps/utils/perpsModeSelectionStorage';
import {
  PredictEventValues,
  selectPredictAvailability,
  usePredictEntryActions,
} from '../../UI/PredictNext';
import { ActionLocation } from '../../../util/analytics/actionButtonTracking';
import CollectiblesMenuIcon from '../../../images/collectibles-menu.svg';
import { collectiblesTestIds } from '../../UI/Collectibles/Collectibles.testIds';
import { selectCollectiblesEnabled } from '../../UI/Collectibles/selectors/featureFlags';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
} from '../../UI/Collectibles/routeNames';

import BottomShape from './components/BottomShape';
import OverlayWithHole from './components/OverlayWithHole';
import TradeMenuDragList, {
  type TradeMenuDragItem,
} from './components/TradeMenuDragList';
import { selectIsFirstTimePerpsUser } from '../../UI/Perps/selectors/perpsController';
import {
  MORPH_COLLAPSE,
  MORPH_CONTENT_FADE_IN,
  MORPH_CONTENT_FADE_OUT,
  SPRINGBOARD_FADE_IN,
  SPRINGBOARD_FADE_OUT,
  SPRINGBOARD_SPRING,
  getMorphRects,
  springboardEnter,
  springboardExit,
  TAB_GROW_BACKDROP_FADE_IN,
  TAB_GROW_BACKDROP_FADE_OUT,
  tabGrowEnter,
  tabGrowExit,
} from './TradeWalletActions.animations';

const bottomMaskHeight = 35;
// The `px-4` gutter the tray sits in and the `mb-4` it clears the bar by, as
// numbers, because the morph animates the surface's own frame.
const TRAY_HORIZONTAL_INSET = 16;
const TRAY_BUTTON_GAP = 16;
// The trade-focused sheet sits on a blur with its own edge, so its page is not dimmed.
const TRADE_FOCUSED_BACKDROP_OPACITY = 0.2;
export const TRADE_FOCUSED_BORDER_OPACITY = 0.2;
const animationDuration = AnimationDuration.Fast;
// TMCU-1969 prototype: the Trade tab's page stays legible under a light wash.
const TAB_BACKDROP_BLUR_INTENSITY = 10;
const TAB_BACKDROP_WASH_OPACITY = 0.5;
const TAB_MENU_WIDTH = 220;
const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

// UIKit draws the glass with continuous (squircle) corners; the clips and borders
// around it need the same curve, or their circular arcs show at each corner.
const continuousCorners = { borderCurve: 'continuous' } satisfies ViewStyle;

// Every sheet without the notch shares these corners. React Native only hands a
// visible border to iOS, which honours the curve, when the view clips; otherwise
// it draws circular arcs itself, as Android always does.
const trayCorners = {
  ...continuousCorners,
  overflow: 'hidden',
  borderRadius: TRADE_TRAY_GLASS_RADIUS,
} satisfies ViewStyle;

// The morph surface stays hidden until the rows report the height it grows to.
const morphStyles = StyleSheet.create({
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
});

export interface TradeWalletActionsParams {
  onDismiss?: () => void;
  /** Measured tab-bar button layout; may be unset until first layout. */
  buttonLayout?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  /** Whether the sheet dips into a peak above the opening button. The floating bar's trailing "+" opens a plain rounded sheet instead. */
  hasBottomNotch?: boolean;
  /**
   * Sit the sheet where it would sit above the floating bar when there is no
   * `buttonLayout` to anchor to: the native iOS 26 bar cannot be measured.
   */
  anchorsToTabBar?: boolean;
  /** TMCU-1969 prototype: grow from the center Trade tab instead of the trailing button. */
  opensFromCenterTab?: boolean;
  /** TMCU-1969 prototype: rendered by the Trade tab scene, not the modal flow. */
  embeddedInTab?: boolean;
  /** Screen captured before the tab switch, shown behind the overlay. */
  snapshotUri?: string;
  /** Tab to return to when the menu closes. */
  returnTo?: string;
  /** Set when the Trade tab is tapped again while the menu is open. */
  dismissRequestedAt?: number;
  /** Called when the menu closes without an action, leaving Trade selected. */
  onMenuClosed?: () => void;
}

function TradeWalletActions() {
  const { navigate } = useNavigation<NavigationProp<CollectiblesParamList>>();
  const {
    onDismiss,
    buttonLayout,
    hasBottomNotch = true,
    anchorsToTabBar = false,
    opensFromCenterTab = false,
    embeddedInTab = false,
    snapshotUri,
    returnTo,
    dismissRequestedAt,
    onMenuClosed,
  } = useParams<TradeWalletActionsParams>();
  const isFirstTimePerpsUser = useSelector(selectIsFirstTimePerpsUser);

  const postCallback = useRef<(() => void | Promise<void>) | undefined>(
    undefined,
  );
  const [visible, setIsVisible] = useState(true);
  const { width: windowWidth } = useWindowDimensions();
  const { height: screenHeight } = useSafeAreaFrame();
  const insets = useSafeAreaInsets();

  const tw = useTailwind();
  const surfaceClass = 'bg-elevated1';
  const { colors } = useTheme();
  // Assignment-only read: exposure is tracked where the experiment surface is
  // owned, the wallet header and the tab bar, so this must not emit it again.
  const { trailingNavBarAction } = useHomeNavBarConfig();
  const isTradeFocusedArm = trailingNavBarAction === 'trade';
  const isNativeTabBarEnabled = useSelector(selectNativeTabBarEnabled);
  // The refreshed bar's menu pops from its button; the control tray slides.
  // TMCU-1969 prototype: the center Trade tab pops the menu the same way.
  const isSpringboardMenu =
    (isTradeFocusedArm && isNativeTabBarEnabled) || opensFromCenterTab;
  const { isBlurAvailable, tint } = useBlurMaterial();
  const { isGlassEnabled, glassColorScheme } = useLiquidGlass();
  // Glass needs one rounded surface; the notched edge is an SVG shape that
  // cannot be glass, so only the plain sheet gets the material.
  const isGlassSheet = isGlassEnabled && !hasBottomNotch;
  const isTranslucentSheet =
    !isGlassSheet && isTradeFocusedArm && isBlurAvailable;

  const glassBorderStyle = useMemo(
    () => ({
      ...trayCorners,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colorWithOpacity(
        colors.border.muted,
        TRADE_TRAY_GLASS_BORDER_OPACITY,
      ),
    }),
    [colors.border.muted],
  );
  // TMCU-1969 prototype: glass is mostly transparent, and iOS draws a shadow
  // from its layer's alpha, so a light backing gives the shadow its body. The
  // token already carries its alpha, so two layers build the depth: a wide,
  // soft ambient shadow and a tight one where the card meets the page.
  const tabMenuShadowStyles = useMemo(() => {
    const base = {
      ...continuousCorners,
      borderRadius: TRADE_TRAY_GLASS_RADIUS,
      backgroundColor: colorWithOpacity(colors.background.default, 0.7),
      shadowColor: colors.shadow.default,
      shadowOpacity: 1,
    };
    return {
      ambient: {
        ...base,
        shadowRadius: 40,
        shadowOffset: { width: 0, height: 16 },
      },
      contact: {
        ...base,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
    };
  }, [colors.background.default, colors.shadow.default]);
  const glassFillStyle = useMemo(
    () => ({
      ...continuousCorners,
      borderRadius: TRADE_TRAY_GLASS_RADIUS,
      opacity: TRADE_TRAY_GLASS_FILL_OPACITY,
    }),
    [],
  );

  // Glass grows its own frame out of the button rather than scaling, which
  // needs the button it came from and a measured tray height.
  const isMorphMenu =
    isSpringboardMenu && isGlassSheet && Boolean(buttonLayout);
  const [trayHeight, setTrayHeight] = useState<number>();
  const morphRects = useMemo(() => {
    if (!buttonLayout || trayHeight === undefined) {
      return undefined;
    }
    return getMorphRects({
      buttonLayout,
      containerHeight: screenHeight,
      containerWidth: windowWidth,
      horizontalInset: TRAY_HORIZONTAL_INSET,
      gap: TRAY_BUTTON_GAP,
      trayHeight,
      trayRadius: TRADE_TRAY_GLASS_RADIUS,
    });
  }, [buttonLayout, screenHeight, trayHeight, windowWidth]);

  const backdropOpacity = useSharedValue(0);
  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));
  // UIVisualEffectView cannot fade by alpha, so the blur ramps its intensity.
  const tabBackdropBlurProps = useAnimatedProps(() => ({
    intensity: backdropOpacity.value * TAB_BACKDROP_BLUR_INTENSITY,
  }));

  const sheetProgress = useSharedValue(0);
  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    opacity: isGlassSheet ? 1 : sheetProgress.value,
    transform: [{ translateY: (1 - sheetProgress.value) * 50 }],
  }));

  const morphProgress = useSharedValue(0);
  const morphContentOpacity = useSharedValue(0);
  const morphAnimatedStyle = useAnimatedStyle(() => {
    if (!morphRects) {
      return {};
    }
    const { from, to } = morphRects;
    const progress = morphProgress.value;
    const between = (start: number, end: number) =>
      interpolate(progress, [0, 1], [start, end]);

    return {
      left: between(from.left, to.left),
      bottom: between(from.bottom, to.bottom),
      width: between(from.width, to.width),
      height: between(from.height, to.height),
      borderRadius: between(from.borderRadius, to.borderRadius),
    };
  });
  const morphContentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: morphContentOpacity.value,
  }));

  useEffect(() => {
    if (!isMorphMenu || !morphRects) {
      return;
    }
    morphProgress.value = withSpring(1, SPRINGBOARD_SPRING);
    morphContentOpacity.value = withTiming(1, MORPH_CONTENT_FADE_IN);
  }, [isMorphMenu, morphContentOpacity, morphProgress, morphRects]);

  useEffect(() => {
    backdropOpacity.value = withTiming(
      isTradeFocusedArm && !embeddedInTab ? TRADE_FOCUSED_BACKDROP_OPACITY : 1,
      opensFromCenterTab
        ? TAB_GROW_BACKDROP_FADE_IN
        : isSpringboardMenu
          ? SPRINGBOARD_FADE_IN
          : { duration: animationDuration, easing: Easing.linear },
    );
    sheetProgress.value = isSpringboardMenu
      ? 1
      : withTiming(1, { duration: animationDuration });
  }, [
    backdropOpacity,
    embeddedInTab,
    isSpringboardMenu,
    isTradeFocusedArm,
    opensFromCenterTab,
    sheetProgress,
  ]);

  const springboardAnchorStyle = useMemo<ViewStyle>(
    () => ({
      transformOrigin: buttonLayout
        ? [buttonLayout.x + buttonLayout.width / 2, '100%', 0]
        : anchorsToTabBar && !opensFromCenterTab
          ? 'right bottom'
          : 'center bottom',
    }),
    [anchorsToTabBar, buttonLayout, opensFromCenterTab],
  );

  const isSwapsEnabled = useSelector((state: RootState) =>
    selectIsSwapsEnabled(state),
  );

  const navigation = useNavigation();

  const canSignTransactions = useSelector(selectCanSignTransactions);
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const isPerpsProModeEnabled = useSelector(selectPerpsProModeEnabledFlag);
  const isPredictEnabled = useSelector(selectPredictAvailability);
  const { openPredict } = usePredictEntryActions();
  const isCollectiblesEnabled = useSelector(selectCollectiblesEnabled);

  const { getTarget } = usePerpsHeaderEntryNavigation();

  const { goToSwaps: goToSwapsBase } = useSwapBridgeNavigation({
    location: SwapBridgeNavigationLocation.MainView,
    sourcePage: 'MainView',
    swapButtonEventLocationOverride: ActionLocation.NAVBAR,
  });

  const dismissRootModalFlow = useCallback(() => {
    if (embeddedInTab) {
      // Runtime route name comes from the native tab that opened the menu.
      // @ts-expect-error -- dynamic native-tab route name is not in the typed
      // root param list; the string is valid at runtime.
      navigation.navigate(returnTo ?? Routes.WALLET.HOME);
      return;
    }
    const parentNavigation = navigation.getParent();
    if (parentNavigation?.canGoBack()) {
      parentNavigation.goBack();
      return;
    }

    navigation.goBack();
  }, [embeddedInTab, navigation, returnTo]);

  const handleExitComplete = useCallback(() => {
    const callback = postCallback.current;
    postCallback.current = undefined;

    // TMCU-1969 prototype: tapping off the menu leaves Trade selected; only
    // picking an action returns to the tab the menu was opened from.
    if (embeddedInTab && !callback) {
      onMenuClosed?.();
      return;
    }

    dismissRootModalFlow();

    if (callback) {
      // Defer navigation until RootModalFlow is fully dismissed so screens
      // on MainNavigator (e.g. StakeModals) are not opened underneath it.
      requestAnimationFrame(() => {
        // Perps navigation is async. The menu has already closed, so the
        // result is intentionally not awaited.
        void callback();
      });
    }
  }, [dismissRootModalFlow, embeddedInTab, onMenuClosed]);

  const handleNavigateBack = useCallback(() => {
    onDismiss?.();
    if (isSpringboardMenu) {
      backdropOpacity.value = withTiming(
        0,
        opensFromCenterTab ? TAB_GROW_BACKDROP_FADE_OUT : SPRINGBOARD_FADE_OUT,
      );
    }
    if (isMorphMenu) {
      morphContentOpacity.value = withTiming(0, MORPH_CONTENT_FADE_OUT);
      morphProgress.value = withTiming(0, MORPH_COLLAPSE, (finished) => {
        if (finished) {
          runOnJS(handleExitComplete)();
        }
      });
      return;
    }
    setIsVisible(false);
  }, [
    backdropOpacity,
    handleExitComplete,
    isMorphMenu,
    isSpringboardMenu,
    morphContentOpacity,
    morphProgress,
    onDismiss,
    opensFromCenterTab,
  ]);

  const initialDismissRequest = useRef(dismissRequestedAt);
  useEffect(() => {
    if (
      dismissRequestedAt &&
      dismissRequestedAt !== initialDismissRequest.current
    ) {
      handleNavigateBack();
    }
    // Only a new request closes the menu; the handler's identity is incidental.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dismissRequestedAt]);

  const onActionSelected = useCallback(
    (callback: () => void | Promise<void>) => {
      postCallback.current = callback;
      handleNavigateBack();
    },
    [handleNavigateBack],
  );

  const goToSwaps = useCallback(() => {
    postCallback.current = () => {
      goToSwapsBase();
    };
    handleNavigateBack();
  }, [goToSwapsBase, handleNavigateBack]);

  const onPerps = useCallback(() => {
    postCallback.current = async () => {
      if (isPerpsProModeEnabled) {
        const hasCompletedModeSelection =
          await hasCompletedPerpsModeSelection();
        if (!hasCompletedModeSelection) {
          openPerpsModeSelection(navigation, { entry: 'trade' });
          return;
        }
      }

      if (isFirstTimePerpsUser) {
        navigate(Routes.PERPS.TUTORIAL);
      } else {
        navigate(Routes.PERPS.ROOT, toPerpsNavigatorScreenParams(getTarget()));
      }
    };
    handleNavigateBack();
  }, [
    handleNavigateBack,
    navigate,
    navigation,
    isFirstTimePerpsUser,
    isPerpsProModeEnabled,
    getTarget,
  ]);

  const onPredict = useCallback(() => {
    postCallback.current = () => {
      openPredict({
        type: 'home',
        entryPoint: PredictEventValues.ENTRY_POINT.MAIN_TRADE_BUTTON,
      });
    };
    handleNavigateBack();
  }, [handleNavigateBack, openPredict]);

  const onCollectibles = useCallback(() => {
    onActionSelected(() => navigate(collectiblesRoutes.root));
  }, [onActionSelected, navigate]);

  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        handleNavigateBack();
        return true;
      };

      const backHandler = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress,
      );

      return () => backHandler.remove();
    }, [handleNavigateBack]),
  );

  const exitingWithNavigateBack = useMemo<EntryOrExitLayoutType>(() => {
    if (!isSpringboardMenu) {
      return FadeOutDown.duration(animationDuration).withCallback(
        (finished) => finished && runOnJS(handleExitComplete)(),
      );
    }
    return () => {
      'worklet';

      return {
        ...(opensFromCenterTab ? tabGrowExit() : springboardExit()),
        callback: (finished: boolean) => {
          if (finished) {
            runOnJS(handleExitComplete)();
          }
        },
      };
    };
  }, [handleExitComplete, isSpringboardMenu, opensFromCenterTab]);

  // Svg fill/stroke take color strings, not classes, so resolve the surface
  // class to its color value.
  const elevatedSurfaceColor = tw.color(surfaceClass);

  const bottomShapeMaskWidth = buttonLayout ? buttonLayout.width * 2 : 0;
  // Same distance the floating bar's top sits from the screen bottom, so the
  // tray lands where the measured-button path puts it.
  const bottomSpacerHeight = anchorsToTabBar
    ? getTabBarFloatingBottomPadding(insets.bottom) + TAB_BAR_FLOATING_HEIGHT
    : 0;

  const menuRows: TradeMenuDragItem[] = [
    ...(AppConstants.SWAPS.ACTIVE
      ? [
          {
            key: 'swap',
            onPress: goToSwaps,
            isDisabled: !isSwapsEnabled,
            node: (
              <ActionListItem
                label={strings('asset_overview.swap')}
                description={
                  opensFromCenterTab
                    ? undefined
                    : strings('asset_overview.swap_description')
                }
                iconName={IconName.SwapVertical}
                onPress={goToSwaps}
                testID={WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON}
                isDisabled={!isSwapsEnabled}
              />
            ),
          },
        ]
      : []),
    ...(isPerpsEnabled
      ? [
          {
            key: 'perps',
            onPress: onPerps,
            isDisabled: !canSignTransactions,
            node: (
              <ActionListItem
                label={strings('asset_overview.perps_button')}
                description={
                  opensFromCenterTab
                    ? undefined
                    : strings('asset_overview.perps_description')
                }
                iconName={IconName.Infinity}
                onPress={onPerps}
                testID={WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON}
                isDisabled={!canSignTransactions}
              />
            ),
          },
        ]
      : []),
    ...(isPredictEnabled
      ? [
          {
            key: 'predict',
            onPress: onPredict,
            isDisabled: !canSignTransactions,
            node: (
              <ActionListItem
                label={strings('asset_overview.predict_button')}
                description={
                  opensFromCenterTab
                    ? undefined
                    : strings('asset_overview.predict_description')
                }
                iconName={IconName.Predictions}
                onPress={onPredict}
                testID={WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON}
                isDisabled={!canSignTransactions}
              />
            ),
          },
        ]
      : []),
    // TMCU-1969 prototype: Collectibles after Predictions; Earn removed.
    ...(isCollectiblesEnabled
      ? [
          {
            key: 'collectibles',
            onPress: onCollectibles,
            node: (
              <ActionListItem
                label={strings('collectibles.title')}
                description={
                  opensFromCenterTab
                    ? undefined
                    : strings('collectibles.trade_menu.description')
                }
                startAccessory={
                  <View style={tw.style('h-6 justify-center')}>
                    <CollectiblesMenuIcon
                      name="collectibles-menu"
                      fill="currentColor"
                      style={tw.style(IconColor.IconDefault, 'h-5 w-5')}
                    />
                  </View>
                }
                endAccessory={
                  opensFromCenterTab ? (
                    <BadgeStatus
                      status={BadgeStatusStatus.New}
                      size={BadgeStatusSize.Md}
                      hasBorder={false}
                      accessibilityLabel={strings(
                        'collectibles.trade_menu.new_badge',
                      )}
                    />
                  ) : undefined
                }
                onPress={onCollectibles}
                testID={collectiblesTestIds.tradeMenuItem}
              />
            ),
          },
        ]
      : []),
  ];

  const actionList = opensFromCenterTab ? (
    <TradeMenuDragList items={menuRows} />
  ) : (
    <>
      {menuRows.map((row) => (
        <React.Fragment key={row.key}>{row.node}</React.Fragment>
      ))}
    </>
  );

  // The surface is clipped to its animating frame, so the rows are laid out at
  // their final width from the first frame and are revealed rather than scaled.
  const morphTray = (
    <Animated.View
      style={[
        tw.style('absolute overflow-hidden'),
        glassBorderStyle,
        morphRects ? morphStyles.visible : morphStyles.hidden,
        morphAnimatedStyle,
      ]}
    >
      <GlassView
        glassEffectStyle="regular"
        colorScheme={glassColorScheme}
        testID={WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          tw.style(surfaceClass),
          { opacity: TRADE_TRAY_GLASS_FILL_OPACITY },
        ]}
      />
      <Animated.View
        onLayout={(event) => setTrayHeight(event.nativeEvent.layout.height)}
        style={[
          tw.style('absolute bottom-0 left-0 py-4'),
          { width: windowWidth - TRAY_HORIZONTAL_INSET * 2 },
          morphContentAnimatedStyle,
        ]}
      >
        {actionList}
      </Animated.View>
    </Animated.View>
  );

  const sheetContent = (
    <Animated.View style={sheetAnimatedStyle}>
      <View
        style={
          opensFromCenterTab
            ? [tw.style('self-center'), { width: TAB_MENU_WIDTH }]
            : tw.style('px-4')
        }
      >
        {isGlassSheet ? (
          <View
            style={[
              tw.style('mb-4'),
              opensFromCenterTab && tabMenuShadowStyles.ambient,
            ]}
          >
            <View
              style={[
                glassBorderStyle,
                opensFromCenterTab && tabMenuShadowStyles.contact,
              ]}
              testID={WalletActionsBottomSheetSelectorsIDs.MENU_GLASS_BORDER}
            >
              <GlassView
                glassEffectStyle="regular"
                colorScheme={glassColorScheme}
                testID={WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER}
                style={[
                  tw.style('p-4 px-0 overflow-hidden'),
                  continuousCorners,
                  { borderRadius: TRADE_TRAY_GLASS_RADIUS },
                ]}
              >
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    tw.style(surfaceClass),
                    glassFillStyle,
                  ]}
                />
                {actionList}
              </GlassView>
            </View>
          </View>
        ) : isTranslucentSheet && !hasBottomNotch ? (
          <BlurView
            testID={WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER}
            tint={tint}
            intensity={BLUR_INTENSITY}
            style={[
              tw.style('p-4 px-0 mb-4'),
              trayCorners,
              {
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colorWithOpacity(
                  colors.border.muted,
                  TRADE_FOCUSED_BORDER_OPACITY,
                ),
              },
            ]}
          >
            {actionList}
          </BlurView>
        ) : (
          <View
            testID={WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER}
            style={[
              tw.style(
                `${surfaceClass} p-4 px-0 border-alternative`,
                hasBottomNotch
                  ? 'rounded-t-2xl border-t border-l border-r'
                  : 'border mb-4',
              ),
              // The notch's bottom edge is an SVG shape cut to the old corners.
              !hasBottomNotch && trayCorners,
            ]}
          >
            {actionList}
          </View>
        )}
        {hasBottomNotch && (
          <View
            style={tw.style('flex-row mt-[-1px]', { height: bottomMaskHeight })}
          >
            <View
              style={tw.style(
                `${surfaceClass} flex-1 rounded-bl-2xl`,
                'border-l border-b border-alternative',
              )}
            />
            <BottomShape
              width={bottomShapeMaskWidth}
              height={bottomMaskHeight}
              peakHeight={16}
              peakBezierLength={25}
              baseBezierLength={55}
              fill={elevatedSurfaceColor}
            />
            <View
              style={tw.style(
                `${surfaceClass} flex-1 rounded-br-2xl`,
                'border-r border-b border-alternative',
              )}
            />
            <View
              pointerEvents="none"
              style={tw.style('absolute bottom-0 inset-x-0 items-center')}
              testID={WalletActionsBottomSheetSelectorsIDs.MENU_BOTTOM_STROKE}
            >
              <BottomShape
                width={bottomShapeMaskWidth + 4}
                height={bottomMaskHeight}
                peakHeight={16}
                peakBezierLength={25}
                baseBezierLength={55}
                strokeOnly
                pathProps={{
                  stroke: colors.border.alternative,
                  strokeWidth: 2,
                }}
              />
            </View>
          </View>
        )}
      </View>
    </Animated.View>
  );

  return (
    <View style={tw.style('flex-1 justify-end')}>
      {embeddedInTab && snapshotUri && (
        <Image
          source={{ uri: snapshotUri }}
          fadeDuration={0}
          style={StyleSheet.absoluteFill}
        />
      )}
      {embeddedInTab && (
        <AnimatedBlurView
          tint={tint}
          animatedProps={tabBackdropBlurProps}
          style={StyleSheet.absoluteFill}
        />
      )}
      <Animated.View style={[StyleSheet.absoluteFill, backdropAnimatedStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleNavigateBack}>
          {embeddedInTab ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: colorWithOpacity(
                    colors.background.default,
                    TAB_BACKDROP_WASH_OPACITY,
                  ),
                },
              ]}
            />
          ) : buttonLayout ? (
            <OverlayWithHole
              width={windowWidth}
              height={screenHeight}
              circleSize={buttonLayout.width - 1}
              circleX={buttonLayout.x + buttonLayout.width / 2}
              circleY={buttonLayout.y + buttonLayout.height / 2}
              fill={colors.overlay.default}
            />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.overlay.default },
              ]}
            />
          )}
        </Pressable>
      </Animated.View>

      {isMorphMenu ? (
        morphTray
      ) : (
        <>
          {visible && (
            <Animated.View
              collapsable={false}
              entering={
                opensFromCenterTab
                  ? tabGrowEnter
                  : isSpringboardMenu
                    ? springboardEnter
                    : undefined
              }
              exiting={exitingWithNavigateBack}
              style={isSpringboardMenu ? springboardAnchorStyle : undefined}
            >
              {sheetContent}
            </Animated.View>
          )}
          <View
            style={tw.style('pointer-events-none', {
              height: buttonLayout
                ? screenHeight - buttonLayout.y
                : bottomSpacerHeight,
            })}
          />
        </>
      )}
    </View>
  );
}

export default TradeWalletActions;
