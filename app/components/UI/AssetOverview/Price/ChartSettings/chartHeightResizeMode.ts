import type { HardwareTier } from '../../../../../util/deviceCapability';

/**
 * How the chart follows the Chart height slider while it is dragged.
 *
 * - `live`: the chart container resizes on every slider update.
 * - `outline`: an outline previews the new height while dragging; the chart
 * resizes once, on release.
 */
export type ChartHeightResizeMode = 'live' | 'outline';

/**
 * Picks the resize mode for a drag. A live resize re-lays out the chart
 * WebView every frame, so LOW hardware ("less animation" in the device
 * capability UX matrix) and users with reduce motion get the outline preview.
 * An unknown tier (`null`) is never treated as LOW. The network tier does not
 * apply: resizing does no network work.
 *
 * @param params - Device signals read when the drag starts.
 * @param params.hardwareTier - Result of `getHardwareTier()`.
 * @param params.reduceMotion - Whether the OS reduce motion setting is on.
 * @returns The resize mode for this drag.
 */
export const resolveChartHeightResizeMode = ({
  hardwareTier,
  reduceMotion,
}: {
  hardwareTier: HardwareTier | null;
  reduceMotion: boolean;
}): ChartHeightResizeMode =>
  hardwareTier === 'LOW' || reduceMotion ? 'outline' : 'live';
