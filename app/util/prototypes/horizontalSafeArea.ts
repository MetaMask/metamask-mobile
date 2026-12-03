// LOCAL-DUO: keep content clear of side system bars (iPhone Duo rail, landscape notch).
import React, { createContext, useContext, useMemo } from 'react';
import {
  Dimensions,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type HorizontalPadding = Pick<ViewStyle, 'paddingLeft' | 'paddingRight'>;
type HorizontalMargin = Pick<ViewStyle, 'marginLeft' | 'marginRight'>;

/**
 * Readable max content width on the Duo (like Monzo on wide screens). Rows
 * keep their own 16pt gutter inside this column.
 */
export const DUO_MAX_CONTENT_WIDTH = 540;
const DUO_ROW_GUTTER = 16;

/**
 * Side insets for the content column: the horizontal safe-area insets, plus,
 * on the Duo, an equal extra amount each side once the space left for content
 * (window - insets - gutters) is wider than `DUO_MAX_CONTENT_WIDTH`, which
 * centres a 540pt column. The outer display (466pt) is narrower, so it only
 * gets the insets; normal iPhones get the insets (0 in portrait) as before.
 */
export const useDuoContentColumnInsets = (): {
  left: number;
  right: number;
} => {
  const { left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDuo = useIsDuoLayout();
  return useMemo(() => {
    const available = width - left - right - DUO_ROW_GUTTER * 2;
    const extra =
      isDuo && available > DUO_MAX_CONTENT_WIDTH
        ? (available - DUO_MAX_CONTENT_WIDTH) / 2
        : 0;
    return { left: left + extra, right: right + extra };
  }, [isDuo, left, right, width]);
};

/**
 * Left/right padding equal to the horizontal safe-area insets (plus the Duo
 * max-width column, see `useDuoContentColumnInsets`).
 *
 * Use on vertical content containers so rows stop at the safe margin. The
 * insets are 0 on a normal portrait iPhone, so nothing changes there.
 *
 * For horizontal scrollers, put this on `contentContainerStyle` (added to the
 * row gutter) and let the scroll view itself stay edge to edge.
 */
export const useHorizontalSafeAreaPadding = (): HorizontalPadding => {
  const { left, right } = useDuoContentColumnInsets();
  return useMemo(
    () => ({ paddingLeft: left, paddingRight: right }),
    [left, right],
  );
};

/**
 * True below a container that already pads itself with
 * `useHorizontalSafeAreaPadding`. Carousels only bleed when this is set, so
 * the same carousel on an unpadded screen is left alone.
 */
const HorizontalSafeAreaPaddedContext = createContext(false);

export const HorizontalSafeAreaPaddedProvider = ({
  children,
  value = true,
}: {
  children: React.ReactNode;
  /** Pass false to opt a subtree back out. */
  value?: boolean;
}) =>
  React.createElement(
    HorizontalSafeAreaPaddedContext.Provider,
    { value },
    children,
  );

const NO_MARGIN: HorizontalMargin = {};
const NO_PADDING: HorizontalPadding = {};

/**
 * For horizontal scrollers inside a padded container: `bleedStyle` pulls the
 * scroller back out to the screen edges (under the rail), and
 * `contentPadding` sets its start/end padding to gutter + inset, so the first
 * and last items still line up with the safe margin.
 *
 * Returns empty styles when the insets are 0 or the parent isn't padded, so
 * the normal iPhone layout keeps its own `px-4` gutter untouched.
 */
export const useHorizontalSafeAreaBleed = (
  gutter = 16,
): { bleedStyle: HorizontalMargin; contentPadding: HorizontalPadding } => {
  const isPadded = useContext(HorizontalSafeAreaPaddedContext);
  const { left, right } = useDuoContentColumnInsets();
  return useMemo(() => {
    if (!isPadded || (left === 0 && right === 0)) {
      return { bleedStyle: NO_MARGIN, contentPadding: NO_PADDING };
    }
    return {
      bleedStyle: { marginLeft: -left, marginRight: -right },
      contentPadding: {
        paddingLeft: gutter + left,
        paddingRight: gutter + right,
      },
    };
  }, [gutter, isPadded, left, right]);
};

/**
 * For edge-to-edge horizontal scrollers that are NOT inside a padded
 * container (e.g. the Explore tab strip): gutter + inset on each side. With
 * zero insets this equals the plain gutter, so normal iPhones are unchanged.
 */
export const useHorizontalSafeAreaContentPadding = (
  gutter = 16,
): HorizontalPadding => {
  const { left, right } = useDuoContentColumnInsets();
  return useMemo(
    () => ({ paddingLeft: gutter + left, paddingRight: gutter + right }),
    [gutter, left, right],
  );
};

/**
 * Set by a screen that wants shared list components below it (which are
 * also used on other screens) to pad themselves by the side insets.
 */
const HorizontalSafeAreaRequestContext = createContext(false);

export const HorizontalSafeAreaRequestProvider = ({
  children,
}: {
  children: React.ReactNode;
}) =>
  React.createElement(
    HorizontalSafeAreaRequestContext.Provider,
    { value: true },
    children,
  );

/**
 * For shared vertical lists: side-inset padding for the content container,
 * only when a parent screen asked for it and there is a side inset.
 * `isPadded` tells the list to wrap its rows in
 * `HorizontalSafeAreaPaddedProvider` so carousels bleed back out.
 */
export const useRequestedHorizontalSafeAreaPadding = (): {
  padding: HorizontalPadding;
  isPadded: boolean;
  hasSideRail: boolean;
} => {
  const isRequested = useContext(HorizontalSafeAreaRequestContext);
  const { left, right } = useDuoContentColumnInsets();
  return useMemo(() => {
    const hasSideRail = left > 0 || right > 0;
    if (!isRequested || !hasSideRail) {
      return { padding: NO_PADDING, isPadded: false, hasSideRail };
    }
    return {
      padding: { paddingLeft: left, paddingRight: right },
      isPadded: true,
      hasSideRail,
    };
  }, [isRequested, left, right]);
};

/**
 * iPhone Duo screens are squarish (466x678 on the sim, ratio ~0.69), while
 * normal iPhones are tall (~0.46). Width alone doesn't work: the Duo sim runs
 * at 466pt wide and still shows the side rail.
 */
const DUO_MIN_ASPECT_RATIO = 0.6;
let unfoldedLayoutLatch: boolean | undefined;

const getIsDuoShape = (width: number, height: number): boolean => {
  const longSide = Math.max(width, height);
  return (
    longSide > 0 && Math.min(width, height) / longSide >= DUO_MIN_ASPECT_RATIO
  );
};

/**
 * Live version of the Duo shape check: follows the window size, so it stays
 * right when the app is folded or unfolded mid-run. Both displays are
 * squarish. Don't use a side rail (horizontal safe-area inset) as the test:
 * the inner display has no rail, so screens fell back to their JS headers.
 * Use this for per-render choices (header items, padding); keep the latched
 * check for options that must not change while mounted.
 */
export const useIsDuoLayout = (): boolean => {
  const { width, height } = useWindowDimensions();
  return getIsDuoShape(width, height);
};

/**
 * Whether the app started on a Duo-shaped (squarish) screen. Read once per
 * JS run and then fixed, because some native options (e.g. a tab's
 * `headerShown`) must not change while mounted. Folding or unfolding mid-run
 * keeps the first answer until the next reload.
 */
export const getIsUnfoldedLayoutLatched = (): boolean => {
  if (unfoldedLayoutLatch === undefined) {
    const { width, height } = Dimensions.get('window');
    unfoldedLayoutLatch = getIsDuoShape(width, height);
  }
  return unfoldedLayoutLatch;
};

/**
 * Set by a flow (e.g. Settings) whose shared headers should move to the
 * native bar on the Duo, so UIKit can put back and trailing actions in the
 * rail. Off everywhere else, so other screens keep their JS headers.
 */
const DuoNativeHeaderScopeContext = createContext(false);

export const DuoNativeHeaderScopeProvider = ({
  children,
}: {
  children: React.ReactNode;
}) =>
  React.createElement(
    DuoNativeHeaderScopeContext.Provider,
    { value: true },
    children,
  );

/** True inside `DuoNativeHeaderScopeProvider` on a Duo-shaped screen. */
export const useIsDuoNativeHeaderScope = (): boolean => {
  const isInScope = useContext(DuoNativeHeaderScopeContext);
  return isInScope && getIsUnfoldedLayoutLatched();
};
