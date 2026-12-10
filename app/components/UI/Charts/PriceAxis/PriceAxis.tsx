import React from 'react';
import { G, Line, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../../../util/theme';

export const PRICE_AXIS_FONT_SIZE = 12;
/** Space between the labels and the chart's right edge. */
export const PRICE_AXIS_EDGE_INSET = 16;
/** Average glyph width as a share of the font size, for sizing the gutter. */
const GLYPH_WIDTH_RATIO = 0.6;
/** Space between the end of a grid line and its label. */
const GRID_LABEL_GAP = 8;

export const PriceAxisSelectorsIDs = {
  CONTAINER: 'price-axis',
  label: (index: number) => `price-axis-label-${index}`,
  gridLine: (index: number) => `price-axis-grid-line-${index}`,
} as const;

export interface PriceAxisLevel {
  value: number;
  label: string;
}

export interface PriceAxisProps {
  // Not named `ticks`: react-native-svg-charts injects its own `ticks` into
  // every chart child, which would overwrite this.
  levels: readonly PriceAxisLevel[];
  /**
   * Maps a value to its y position. `react-native-svg-charts` injects this
   * when the axis is a chart child; a custom SVG chart passes its own.
   */
  y?: (value: number) => number;
  /** Full drawing width. Injected the same way as `y`. */
  width?: number;
}

/**
 * Width to reserve on the chart's right for the labels, so the plot can
 * shrink to make room. `0` when there is nothing to show.
 */
export function getPriceAxisWidth(levels: readonly PriceAxisLevel[]): number {
  if (levels.length === 0) return 0;
  const longest = Math.max(...levels.map((level) => level.label.length));
  return (
    Math.ceil(longest * PRICE_AXIS_FONT_SIZE * GLYPH_WIDTH_RATIO) +
    PRICE_AXIS_EDGE_INSET
  );
}

/**
 * Right-aligned price labels, each with a faint grid line across the plot,
 * drawn inside a chart's SVG. Render it before the price line so the grid
 * sits behind it.
 */
const PriceAxis = ({
  levels,
  y,
  width,
}: PriceAxisProps): React.ReactElement | null => {
  const { colors } = useTheme();

  if (!y || !width || levels.length === 0) return null;

  const labelX = width - PRICE_AXIS_EDGE_INSET;
  const gridEndX = Math.max(
    width - getPriceAxisWidth(levels) - GRID_LABEL_GAP,
    0,
  );
  // SVG baselines sit on the y coordinate; this lowers the text to center it.
  const baselineOffset = PRICE_AXIS_FONT_SIZE / 3;

  return (
    <G testID={PriceAxisSelectorsIDs.CONTAINER}>
      {levels.map((level, index) => {
        if (index > 0 && level.label === levels[index - 1].label) return null;
        const levelY = y(level.value);
        return (
          <G key={`${level.value}-${index}`}>
            <Line
              testID={PriceAxisSelectorsIDs.gridLine(index)}
              x1={0}
              x2={gridEndX}
              y1={levelY}
              y2={levelY}
              stroke={colors.border.muted}
              strokeWidth={1}
            />
            <SvgText
              testID={PriceAxisSelectorsIDs.label(index)}
              x={labelX}
              y={levelY + baselineOffset}
              textAnchor="end"
              fontSize={PRICE_AXIS_FONT_SIZE}
              fontWeight="500"
              fill={colors.text.muted}
            >
              {level.label}
            </SvgText>
          </G>
        );
      })}
    </G>
  );
};

export default PriceAxis;
