import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, type View } from 'react-native';
import type { NativeStackHeaderItem } from '@react-navigation/native-stack';
import {
  Box,
  ButtonIcon,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import StorageWrapper from '../../../../../store/storage-wrapper';
import { useNativeHeader } from '../../../../hooks/useNativeHeader';
import { MoneyHeaderTestIds } from './MoneyHeader.testIds';
import MoneyMfaHeaderBadge from '../MoneyMfa/MoneyMfaHeaderBadge';

export interface MoneyNativeHeaderParams {
  onMenuPress: () => void;
  onBack?: () => void;
  isEnabled: boolean;
  isMfaEnabled?: boolean;
  onMfaBadgePress?: () => void;
  isMfaBadgeHighlighted?: boolean;
}

const MONEY_TITLE_SCREEN_INSET = 16;

/** Frames to keep trying while UIKit hasn't placed the item (about 0.25–0.5s). */
const MAX_PLACEMENT_RETRIES = 30;

const HIDDEN_STYLE = { opacity: 0 };

/**
 * Where UIKit put the leading bar item, by window width. It depends on the
 * device and iOS release, and JS can only read it once UIKit has placed the
 * item, so it's kept in memory and on disk: after the first reading, every
 * mount and cold start draws the title in place.
 */
const insetByBarWidth = new Map<number, number>();

const MONEY_TITLE_UI_KIT_INSET_STORAGE_KEY_PREFIX = 'moneyTitleUiKitInset:';

const insetStorageKey = (barWidth: number) =>
  `${MONEY_TITLE_UI_KIT_INSET_STORAGE_KEY_PREFIX}${Platform.Version}:${barWidth}`;

const recallInset = (barWidth: number): number | undefined => {
  if (!insetByBarWidth.has(barWidth)) {
    const stored = Number(
      StorageWrapper.getItemSync(insetStorageKey(barWidth)),
    );
    if (stored > 0) {
      insetByBarWidth.set(barWidth, stored);
    }
  }
  return insetByBarWidth.get(barWidth);
};

const rememberInset = (barWidth: number, inset: number) => {
  if (insetByBarWidth.get(barWidth) === inset) {
    return;
  }
  insetByBarWidth.set(barWidth, inset);
  // A lost write only costs the next cold start a hidden frame or two.
  StorageWrapper.setItem(insetStorageKey(barWidth), String(inset)).catch(
    () => undefined,
  );
};

export const resetMoneyTitleInsetCacheForTests = (): void => {
  insetByBarWidth.clear();
};

export const clearMoneyTitleInsetCache = async (): Promise<void> => {
  const keys = await StorageWrapper.getAllKeys();
  const insetKeys = keys.filter((key) =>
    key.startsWith(MONEY_TITLE_UI_KIT_INSET_STORAGE_KEY_PREFIX),
  );

  await Promise.all(
    insetKeys.map(async (key) => {
      await StorageWrapper.removeItem(key);
    }),
  );
  insetByBarWidth.clear();
};

interface Reading {
  barWidth: number;
  inset: number;
}

const MoneyNativeTitle = ({
  alignToScreenEdge,
  children,
}: {
  alignToScreenEdge: boolean;
  children?: React.ReactNode;
}) => {
  const containerRef = useRef<View>(null);
  const { width: barWidth } = useWindowDimensions();
  const [reading, setReading] = useState<Reading>();
  // Bumped by each measurement, so an older one still retrying stops.
  const measurementRef = useRef(0);

  const measure = useCallback(() => {
    if (!alignToScreenEdge) {
      return;
    }
    measurementRef.current += 1;
    const measurement = measurementRef.current;
    let retriesLeft = MAX_PLACEMENT_RETRIES;

    const read = () => {
      containerRef.current?.measureInWindow((x) => {
        if (measurement !== measurementRef.current) {
          return;
        }
        if (x > 0) {
          rememberInset(barWidth, x);
          setReading((current) =>
            current?.barWidth === barWidth && current.inset === x
              ? current
              : { barWidth, inset: x },
          );
          return;
        }
        // 0: UIKit hasn't placed the item yet, or it's off screen.
        if (retriesLeft > 0) {
          retriesLeft -= 1;
          requestAnimationFrame(read);
          return;
        }
        // Never placed: show the title uncorrected rather than keep it
        // hidden, but never replace a position that's already known.
        setReading((current) =>
          current?.barWidth === barWidth || recallInset(barWidth) !== undefined
            ? current
            : { barWidth, inset: MONEY_TITLE_SCREEN_INSET },
        );
      });
    };

    read();
  }, [alignToScreenEdge, barWidth]);

  // onLayout catches size changes. This catches mount and a new window width
  // (rotation, iPad multitasking), which don't fire onLayout.
  useEffect(() => {
    measure();
  }, [measure]);

  let inset: number | undefined;
  if (alignToScreenEdge) {
    inset =
      reading?.barWidth === barWidth ? reading.inset : recallInset(barWidth);
  }
  const offsetX = inset === undefined ? 0 : MONEY_TITLE_SCREEN_INSET - inset;

  return (
    <Box
      ref={containerRef}
      onLayout={measure}
      className="overflow-visible"
      // Hidden until its position is known, so it never draws at UIKit's
      // inset and then jumps.
      style={
        alignToScreenEdge && inset === undefined ? HIDDEN_STYLE : undefined
      }
      testID={MoneyHeaderTestIds.TITLE_CONTAINER}
    >
      {/* A transform, not a margin: a margin resizes the bar item, and UIKit
          can then leave it off-centre in its wrapper. It sits on this child
          so that measuring the container never includes it. */}
      <Box
        className="flex-row items-center gap-1"
        style={offsetX ? { transform: [{ translateX: offsetX }] } : undefined}
        testID={MoneyHeaderTestIds.TITLE_ROW}
      >
        <Text variant={TextVariant.HeadingLg} testID={MoneyHeaderTestIds.TITLE}>
          {strings('money.title')}
        </Text>
        {children}
      </Box>
    </Box>
  );
};

/**
 * The Money header as a native iOS 26 bar: an inline "Money" title, with the
 * options menu on the right. Returns whether the native bar is on, so the
 * caller skips the JS `MoneyHeader`.
 */
export const useMoneyNativeHeader = ({
  onMenuPress,
  onBack,
  isEnabled,
  isMfaEnabled,
  onMfaBadgePress,
  isMfaBadgeHighlighted,
}: MoneyNativeHeaderParams): boolean => {
  const leftItems = useCallback((): NativeStackHeaderItem[] => {
    const titleItem: NativeStackHeaderItem = {
      type: 'custom',
      hidesSharedBackground: true,
      element: (
        // UIKit's leading bar-item inset varies by device width. Measure the
        // root title and move it to the screen's 16pt content inset. A pushed
        // screen keeps the system inset so the title clears the back button.
        <MoneyNativeTitle alignToScreenEdge={!onBack}>
          {/* Always laid out, so turning 2-step verification on or off never
              resizes the bar item. */}
          <Box
            style={isMfaEnabled ? undefined : HIDDEN_STYLE}
            pointerEvents={isMfaEnabled ? 'auto' : 'none'}
            accessibilityElementsHidden={!isMfaEnabled}
            importantForAccessibility={
              isMfaEnabled ? 'auto' : 'no-hide-descendants'
            }
            testID={MoneyHeaderTestIds.MFA_BADGE_SLOT}
          >
            <MoneyMfaHeaderBadge
              onPress={onMfaBadgePress}
              isHighlighted={Boolean(isMfaEnabled && isMfaBadgeHighlighted)}
            />
          </Box>
        </MoneyNativeTitle>
      ),
    };
    if (!onBack) {
      return [titleItem];
    }
    return [
      {
        type: 'button',
        label: strings('navigation.back'),
        icon: { type: 'sfSymbol', name: 'chevron.backward' },
        onPress: onBack,
        sharesBackground: false,
      },
      titleItem,
    ];
  }, [onBack, isMfaEnabled, onMfaBadgePress, isMfaBadgeHighlighted]);

  const rightItems = useCallback(
    (): NativeStackHeaderItem[] => [
      {
        type: 'custom',
        element: (
          <Box className="px-1">
            <ButtonIcon
              iconName={IconName.MoreVertical}
              onPress={onMenuPress}
              accessibilityLabel="Menu"
              testID={MoneyHeaderTestIds.MENU_BUTTON}
              className="bg-transparent"
            />
          </Box>
        ),
      },
    ],
    [onMenuPress],
  );

  return useNativeHeader({
    leftItems,
    rightItems,
    isEnabled,
    // The screen draws its own backdrop under the bar.
    hidesScrollEdgeEffect: true,
  });
};
