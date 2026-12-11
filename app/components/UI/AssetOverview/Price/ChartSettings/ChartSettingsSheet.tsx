/**
 * Chart settings bottom sheet, opened from the IndicatorBar gear on Token
 * Details. Rendered in place as the last child of the screen (above the
 * sticky footer), not as a navigation route.
 *
 * MMDS composition: `BottomSheetOverlay`, `BottomSheetHeader`, `Box`, `Text`
 * and `Slider` are used as-is. The dialog shell is custom because MMDS
 * `BottomSheetDialog` paints its surface on the view that holds the children,
 * so the children can't stay visible while the surface fades. The shell
 * mirrors the MMDS dialog visuals (surface classes, `shadowLg`, handle,
 * timings).
 *
 * Grip behaviour: touching the slider fades all chrome (overlay, surface,
 * handle, header, labels) to 0, makes it non-interactive and hides it from
 * assistive tech, so only the slider stays visible over the resizing chart.
 * On release the height is saved and the chrome fades back in. Drag to
 * dismiss is attached to the handle + header only, so it never competes with
 * the slider's pan.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { View, type ViewStyle, useWindowDimensions } from 'react-native';
import Animated, {
  type AnimatedStyle,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Theme,
  useTailwind,
  useTheme,
} from '@metamask/design-system-twrnc-preset';
import {
  AnimationDuration,
  darkTheme,
  lightTheme,
} from '@metamask/design-tokens';
import {
  BottomSheetHeader,
  BottomSheetOverlay,
  Box,
  FontWeight,
  Slider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  MAX_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
  MIN_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
} from '../tokenOverviewChart.constants';
import {
  useChartSettings,
  useChartSettingsFooterRef,
} from './ChartSettingsContext';
import { useChartHeightDrag } from './useChartHeightDrag';
import { ChartSettingsSheetSelectorsIDs } from './ChartSettingsSheet.testIds';

/** Same open/close timing as MMDS `BottomSheetDialog` + `BottomSheetOverlay`. */
const OPEN_MS = AnimationDuration.Fast;
const FADE_OUT_MS = AnimationDuration.Quickly;
const FADE_IN_MS = AnimationDuration.Promptly;
/**
 * Mirrors MMDS `BottomSheetDialog.constants` (not exported): dismiss when 60%
 * of the sheet is offscreen or on a downward fling faster than 300.
 */
const DISMISS_DISTANCE_RATIO = 0.6;
const DISMISS_VELOCITY = 300;
/** Restores the chrome if a touch ended without a slider commit. */
const RELEASE_FALLBACK_MS = 300;
/** Slider resolution (fraction of the screen height). */
const SLIDER_STEP = 0.001;
/**
 * Mirrors the MMDS `BottomSheetDialog` surface. The 32px radius is the MMDS
 * dialog's own value; no preset `rounded-*` class maps to it.
 */
const SHEET_SURFACE_CLASSES =
  'bg-elevated1 rounded-t-[32px] border border-muted border-b-0';

/** Shared with every section so each can fade its own chrome on grip. */
interface ChartSettingsChrome {
  chromeStyle: AnimatedStyle<ViewStyle>;
  isGripped: boolean;
}
const ChartSettingsChromeContext = createContext<ChartSettingsChrome>({
  chromeStyle: {},
  isGripped: false,
});

/** Props that hide faded chrome from touches and assistive tech. */
const hiddenWhileGripped = (isGripped: boolean) =>
  ({
    pointerEvents: isGripped ? 'none' : 'auto',
    accessibilityElementsHidden: isGripped,
    importantForAccessibility: isGripped ? 'no-hide-descendants' : 'auto',
  }) as const;

/** Window-Y of the footer button row's top, measured on mount. */
const useFooterButtonsTop = () => {
  const footerButtonsRef = useChartSettingsFooterRef();
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    footerButtonsRef?.current?.measureInWindow((_x, y, _w, h) => {
      if (h > 0) setTop(y);
    });
  }, [footerButtonsRef]);
  return top;
};

/** Titled section. The title fades with the rest of the chrome on grip. */
const ChartSettingsSection = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => {
  const { chromeStyle, isGripped } = useContext(ChartSettingsChromeContext);
  return (
    <Box className="px-4 py-2">
      <Animated.View style={chromeStyle} {...hiddenWhileGripped(isGripped)}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          accessibilityRole="header"
        >
          {title}
        </Text>
      </Animated.View>
      {children}
    </Box>
  );
};

/** "Chart height" section. */
const ChartHeightSection = ({
  heightRatio,
  onGripChange,
}: {
  heightRatio: number;
  onGripChange: (gripped: boolean) => void;
}) => {
  const tw = useTailwind();
  const { chromeStyle } = useContext(ChartSettingsChromeContext);
  const drag = useChartHeightDrag();
  const [value, setValue] = useState(heightRatio);
  const isTouchingRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearFallback = () => {
    if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
    fallbackTimerRef.current = null;
  };
  useEffect(() => clearFallback, []);

  const release = useCallback(() => {
    clearFallback();
    if (!isTouchingRef.current) return;
    isTouchingRef.current = false;
    onGripChange(false);
  }, [onGripChange]);

  // Fade out on finger down (before the pan activates) so the chart is
  // visible right away.
  const handleTouchStart = useCallback(() => {
    clearFallback();
    if (isTouchingRef.current) return;
    isTouchingRef.current = true;
    drag.onDragStart();
    onGripChange(true);
  }, [drag, onGripChange]);

  // The slider's pan can claim the JS touch, so `onDragEnd` is the main
  // release signal. This covers touches that never reach the slider.
  const handleTouchEnd = useCallback(() => {
    clearFallback();
    fallbackTimerRef.current = setTimeout(release, RELEASE_FALLBACK_MS);
  }, [release]);

  const handleValueChange = useCallback(
    (next: number) => {
      setValue(next);
      drag.onValueChange(next);
    },
    [drag],
  );

  const handleDragEnd = useCallback(
    (final: number) => {
      setValue(final);
      drag.onDragEnd(final);
      release();
    },
    [drag, release],
  );

  return (
    <ChartSettingsSection
      title={strings('asset_overview.chart_settings.height_title')}
    >
      <Animated.View
        style={[tw.style('flex-row justify-between mt-1 mb-2'), chromeStyle]}
        pointerEvents="none"
      >
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('asset_overview.chart_settings.height_min_label')}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ChartSettingsSheetSelectorsIDs.HEIGHT_VALUE}
        >
          {strings('asset_overview.chart_settings.height_value', {
            percent: Math.round(value * 100),
          })}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('asset_overview.chart_settings.height_max_label')}
        </Text>
      </Animated.View>
      {/* Detects finger down before the slider's pan activates. */}
      <View
        testID={ChartSettingsSheetSelectorsIDs.HEIGHT_CONTROL}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <Slider
          testID={ChartSettingsSheetSelectorsIDs.HEIGHT_SLIDER}
          value={value}
          minimumValue={MIN_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO}
          maximumValue={MAX_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO}
          step={SLIDER_STEP}
          onValueChange={handleValueChange}
          onDragEnd={handleDragEnd}
        />
      </View>
    </ChartSettingsSection>
  );
};

const ChartSettingsSheet = ({
  heightRatio,
  onClose,
}: {
  heightRatio: number;
  onClose: () => void;
}) => {
  const tw = useTailwind();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const footerButtonsTop = useFooterButtonsTop();
  // Window-Y of the sheet root's bottom edge. Measured because Token Details
  // can be presented as a modal card offset from the top of the window.
  const rootRef = useRef<View>(null);
  const [rootBottom, setRootBottom] = useState<number | null>(null);
  const measureRoot = useCallback(() => {
    rootRef.current?.measureInWindow((_x, y, _w, h) => {
      if (h > 0) setRootBottom(y + h);
    });
  }, []);
  // The content ends where the footer's button row starts (that row already
  // clears the safe area). Without a footer, clear the safe area like the
  // MMDS dialog.
  const contentBottom =
    footerButtonsTop === null || rootBottom === null
      ? bottomInset
      : Math.max(bottomInset, rootBottom - footerButtonsTop);
  const [isGripped, setIsGripped] = useState(false);
  const shadowLg = (theme === Theme.Light ? lightTheme : darkTheme).shadows.size
    .lg;

  /** 0 = hidden, 1 = open (drives overlay + slide). */
  const openProgress = useSharedValue(0);
  /** 1 = chrome visible, 0 = only the slider visible. */
  const chrome = useSharedValue(1);
  const translateY = useSharedValue(windowHeight);
  const sheetHeight = useSharedValue(windowHeight);
  const isClosing = useRef(false);

  useEffect(() => {
    const duration = reduceMotion ? 0 : OPEN_MS;
    openProgress.value = withTiming(1, { duration });
    translateY.value = withTiming(0, { duration });
  }, [openProgress, reduceMotion, translateY]);

  const requestClose = useCallback(() => {
    if (isClosing.current) return;
    isClosing.current = true;
    const duration = reduceMotion ? 0 : OPEN_MS;
    openProgress.value = withTiming(0, { duration });
    translateY.value = withTiming(
      sheetHeight.value,
      { duration },
      (finished) => {
        if (finished) scheduleOnRN(onClose);
      },
    );
  }, [onClose, openProgress, reduceMotion, sheetHeight, translateY]);

  const handleGripChange = useCallback(
    (gripped: boolean) => {
      setIsGripped(gripped);
      const duration = gripped ? FADE_OUT_MS : FADE_IN_MS;
      chrome.value = withTiming(gripped ? 0 : 1, {
        duration: reduceMotion ? 0 : duration,
      });
    },
    [chrome, reduceMotion],
  );

  const dismissPan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((event) => {
      'worklet';
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      'worklet';
      const shouldClose =
        event.translationY > sheetHeight.value * DISMISS_DISTANCE_RATIO ||
        event.velocityY > DISMISS_VELOCITY;
      if (shouldClose) {
        scheduleOnRN(requestClose);
      } else {
        translateY.value = withTiming(0, { duration: OPEN_MS });
      }
    });

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value * chrome.value,
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chrome.value }));

  const closeLabel = strings('navigation.close');

  return (
    <ChartSettingsChromeContext.Provider value={{ chromeStyle, isGripped }}>
      <Box
        ref={rootRef}
        onLayout={measureRoot}
        className="absolute inset-0 justify-end"
        pointerEvents="box-none"
        testID={ChartSettingsSheetSelectorsIDs.SHEET}
      >
        <Animated.View
          style={[tw.style('absolute inset-0'), overlayStyle]}
          {...hiddenWhileGripped(isGripped)}
        >
          <BottomSheetOverlay
            onPress={requestClose}
            touchableOpacityProps={{
              accessibilityRole: 'button',
              accessibilityLabel: closeLabel,
            }}
          />
        </Animated.View>

        <Animated.View
          style={[{ paddingBottom: contentBottom }, sheetStyle]}
          onLayout={(event) => {
            sheetHeight.value = event.nativeEvent.layout.height;
          }}
          pointerEvents="box-none"
          accessibilityViewIsModal
        >
          {/* MMDS dialog surface on its own layer so it can fade on grip. */}
          <Animated.View
            style={[
              tw.style('absolute inset-0', SHEET_SURFACE_CLASSES),
              shadowLg,
              chromeStyle,
            ]}
            pointerEvents="none"
          />
          <GestureDetector gesture={dismissPan}>
            <Animated.View
              style={chromeStyle}
              {...hiddenWhileGripped(isGripped)}
            >
              {/* Same handle as MMDS `BottomSheetDialog`. */}
              <Box className="items-center self-stretch p-1">
                <Box className="h-1 w-10 rounded-sm bg-border-muted" />
              </Box>
              <BottomSheetHeader
                onClose={requestClose}
                closeButtonProps={{
                  accessibilityLabel: closeLabel,
                  testID: ChartSettingsSheetSelectorsIDs.CLOSE_BUTTON,
                }}
                textProps={{ accessibilityRole: 'header' }}
              >
                {strings('asset_overview.chart_settings.title')}
              </BottomSheetHeader>
            </Animated.View>
          </GestureDetector>

          <ChartHeightSection
            heightRatio={heightRatio}
            onGripChange={handleGripChange}
          />
        </Animated.View>
      </Box>
    </ChartSettingsChromeContext.Provider>
  );
};

/**
 * Mounts the Chart settings sheet while it is open. Place it as the last
 * child of the Token Details screen so it renders above the content.
 */
export const ChartSettingsSheetHost = () => {
  const settings = useChartSettings();
  if (!settings?.isSheetOpen) return null;
  return (
    <ChartSettingsSheet
      heightRatio={settings.heightRatio}
      onClose={settings.closeSheet}
    />
  );
};
