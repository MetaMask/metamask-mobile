/**
 * The wallet home scroll view extends underneath the floating tab bar, so a
 * header can be reported as displayed while the bar covers its tap point.
 */
export interface VerticalRect {
  y: number;
  height: number;
}

// Pixels of breathing room around the bar; tuned by eye, not derived from dp.
const TAB_BAR_TOP_PADDING_PX = 16;
const CLEARANCE_MARGIN_PX = 24;

/**
 * How far (in px) the home list must scroll for `target` to sit fully above the
 * floating tab bar. 0 when it is already clear.
 *
 * @param tabBarTop Top edge (y) of the tab bar's first button.
 */
export function pixelsToClearTabBar(
  target: VerticalRect,
  tabBarTop: number,
): number {
  const barEdge = tabBarTop - TAB_BAR_TOP_PADDING_PX;
  const targetBottom = target.y + target.height;
  return Math.max(0, Math.ceil(targetBottom + CLEARANCE_MARGIN_PX - barEdge));
}

// Mirrors TabBarFloating.constants.ts (app/component-library/components/
// Navigation/TabBarFloating). Not imported: that module pulls in the React
// Native design system.
const TAB_BAR_FLOATING_HEIGHT_DP = 62;
const TAB_BAR_FLOATING_SYSTEM_BAR_GAP_DP = 16;
// Android three-button navigation, the largest bottom inset the bar sits on.
const MAX_BOTTOM_INSET_DP = 48;
// Covers the trade button lifting while the trade tray is open.
const LIFT_MARGIN_DP = 40;
// Phones top out at xxxhdpi (4x). iOS window rects are already in points.
const MAX_ANDROID_DENSITY = 4;

/**
 * Highest y the floating tab bar can reach on this screen. A target that
 * clears this edge clears the bar, so its position need not be queried.
 */
export function floatingTabBarBandTop(
  windowHeight: number,
  isAndroid: boolean,
): number {
  const bandDp =
    MAX_BOTTOM_INSET_DP +
    TAB_BAR_FLOATING_SYSTEM_BAR_GAP_DP +
    TAB_BAR_FLOATING_HEIGHT_DP +
    LIFT_MARGIN_DP;
  return windowHeight - bandDp * (isAndroid ? MAX_ANDROID_DENSITY : 1);
}
