import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { playSelection } from '../../../../util/haptics';

export interface TradeMenuDragItem {
  key: string;
  node: ReactNode;
  onPress: () => void;
  isDisabled?: boolean;
}

interface RowFrame {
  y: number;
  height: number;
}

const HIGHLIGHT_INSET = 8;
const HIGHLIGHT_RADIUS = 12;
const HIGHLIGHT_FADE_OUT = { duration: 150 };
const NO_ROW = -1;

const highlightCorners = {
  borderCurve: 'continuous',
  borderRadius: HIGHLIGHT_RADIUS,
} satisfies ViewStyle;

/**
 * TMCU-1969 prototype: the trade menu's rows behave like a native iOS menu.
 * Touching a row highlights it at once, sliding moves the highlight from row
 * to row with a selection tick, and lifting the finger opens the row under it.
 * Lifting outside the menu cancels.
 */
const TradeMenuDragList = ({
  items,
}: {
  items: TradeMenuDragItem[];
}): React.JSX.Element => {
  const tw = useTailwind();
  const rowFrames = useSharedValue<RowFrame[]>([]);
  const listWidth = useSharedValue(0);
  const enabledRows = useSharedValue<boolean[]>([]);
  const activeRow = useSharedValue(NO_ROW);
  const highlightTop = useSharedValue(0);
  const highlightHeight = useSharedValue(0);
  const highlightOpacity = useSharedValue(0);

  const onPressRef = useRef(items);
  onPressRef.current = items;

  // Rows report their layouts in one burst, and a shared value read back on
  // the JS thread can lag its last write, so the frames are collected here.
  const rowFramesRef = useRef<RowFrame[]>([]);

  useEffect(() => {
    enabledRows.value = items.map((item) => !item.isDisabled);
    if (rowFramesRef.current.length > items.length) {
      rowFramesRef.current.length = items.length;
      rowFrames.value = [...rowFramesRef.current];
    }
  }, [enabledRows, items, rowFrames]);

  const selectRow = useCallback((index: number): void => {
    onPressRef.current[index]?.onPress();
  }, []);

  const onListLayout = useCallback(
    (event: LayoutChangeEvent): void => {
      listWidth.value = event.nativeEvent.layout.width;
    },
    [listWidth],
  );

  const rowLayoutHandlersRef = useRef<
    Map<number, (event: LayoutChangeEvent) => void>
  >(new Map());
  const getRowLayoutHandler = useCallback(
    (index: number): ((event: LayoutChangeEvent) => void) => {
      let handler = rowLayoutHandlersRef.current.get(index);
      if (!handler) {
        handler = (event: LayoutChangeEvent): void => {
          const { y, height } = event.nativeEvent.layout;
          rowFramesRef.current[index] = { y, height };
          rowFrames.value = [...rowFramesRef.current];
        };
        rowLayoutHandlersRef.current.set(index, handler);
      }
      return handler;
    },
    [rowFrames],
  );

  const gesture = useMemo(() => {
    const rowAt = (x: number, y: number): number => {
      'worklet';
      if (x < 0 || x > listWidth.value) {
        return NO_ROW;
      }
      const frames = rowFrames.value;
      for (let index = 0; index < frames.length; index++) {
        const frame = frames[index];
        if (frame && y >= frame.y && y < frame.y + frame.height) {
          return enabledRows.value[index] ? index : NO_ROW;
        }
      }
      return NO_ROW;
    };

    const highlight = (index: number, isFirstTouch: boolean): void => {
      'worklet';
      if (index === activeRow.value) {
        return;
      }
      activeRow.value = index;
      if (index === NO_ROW) {
        highlightOpacity.value = withTiming(0, HIGHLIGHT_FADE_OUT);
        return;
      }
      const frame = rowFrames.value[index];
      highlightTop.value = frame.y;
      highlightHeight.value = frame.height;
      highlightOpacity.value = 1;
      if (!isFirstTouch) {
        scheduleOnRN(playSelection);
      }
    };

    return Gesture.Manual()
      .onTouchesDown((event, manager) => {
        const touch = event.changedTouches[0];
        manager.activate();
        highlight(rowAt(touch.x, touch.y), true);
      })
      .onTouchesMove((event) => {
        const touch = event.changedTouches[0];
        highlight(rowAt(touch.x, touch.y), false);
      })
      .onTouchesUp((event, manager) => {
        const touch = event.changedTouches[0];
        const index = rowAt(touch.x, touch.y);
        activeRow.value = NO_ROW;
        highlightOpacity.value = withTiming(0, HIGHLIGHT_FADE_OUT);
        if (index !== NO_ROW) {
          scheduleOnRN(selectRow, index);
        }
        manager.end();
      })
      .onTouchesCancelled((_event, manager) => {
        activeRow.value = NO_ROW;
        highlightOpacity.value = withTiming(0, HIGHLIGHT_FADE_OUT);
        manager.fail();
      });
  }, [
    activeRow,
    enabledRows,
    highlightHeight,
    highlightOpacity,
    highlightTop,
    listWidth,
    rowFrames,
    selectRow,
  ]);

  const highlightStyle = useAnimatedStyle(() => ({
    top: highlightTop.value,
    height: highlightHeight.value,
    opacity: highlightOpacity.value,
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={onListLayout}>
        <Animated.View
          pointerEvents="none"
          style={[
            tw.style('absolute bg-pressed'),
            highlightCorners,
            { left: HIGHLIGHT_INSET, right: HIGHLIGHT_INSET },
            highlightStyle,
          ]}
        />
        {items.map((item, index) => (
          <View
            key={item.key}
            pointerEvents="none"
            onLayout={getRowLayoutHandler(index)}
          >
            {item.node}
          </View>
        ))}
      </View>
    </GestureDetector>
  );
};

export default TradeMenuDragList;
