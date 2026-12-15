import React, { useMemo, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Box } from '@metamask/design-system-react-native';
import { useTheme } from '../../../../../../../util/theme';
import { buildWindowChart } from '../../../../events/window';
import type { LivelinePoint } from '../../../../../Charts/LivelineChart/LivelineChart.types';

const PADDING_Y = 16;
const END_DOT_RADIUS = 4;
const END_HALO_RADIUS = 8;

/**
 * The Up/Down card's chart look at page size: a straight line over the
 * points, a dashed line at the price to beat and an end dot. No animation and
 * no WebView: the page uses it on LOW hardware in place of LivelineChart.
 * The path is memoised from the series, so it redraws only when a flush of
 * the series arrives.
 */
export const UpDownStaticChart = React.memo(
  ({
    data,
    value,
    priceToBeat,
    color,
    height,
    testID,
  }: {
    data: readonly LivelinePoint[];
    /** The newest tick: keeps the end dot aligned with Current price. */
    value?: number;
    priceToBeat: number | undefined;
    color: string;
    height: number;
    testID?: string;
  }) => {
    const { colors } = useTheme();
    const [width, setWidth] = useState(0);
    const handleLayout = (event: LayoutChangeEvent) => {
      const next = Math.round(event.nativeEvent.layout.width);
      setWidth((current) => (current === next ? current : next));
    };
    const values = useMemo(() => {
      const points = data.map((point) => point.value);
      if (
        value !== undefined &&
        Number.isFinite(value) &&
        points[points.length - 1] !== value
      ) {
        points.push(value);
      }
      return points;
    }, [data, value]);
    const { path, end, targetY } = useMemo(
      () =>
        buildWindowChart({
          values,
          target: priceToBeat,
          width,
          height,
          paddingY: PADDING_Y,
          paddingRight: END_HALO_RADIUS,
        }),
      [values, priceToBeat, width, height],
    );

    return (
      <Box testID={testID} onLayout={handleLayout} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {targetY === undefined ? null : (
              <Line
                x1={0}
                x2={width}
                y1={targetY}
                y2={targetY}
                stroke={colors.icon.alternative}
                strokeDasharray="3,4"
                strokeWidth={1}
                opacity={0.5}
              />
            )}
            {path ? (
              <Path
                d={path}
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
            {end ? (
              <>
                <Circle
                  cx={end.x}
                  cy={end.y}
                  r={END_HALO_RADIUS}
                  fill={color}
                  opacity={0.2}
                />
                <Circle cx={end.x} cy={end.y} r={END_DOT_RADIUS} fill={color} />
              </>
            ) : null}
          </Svg>
        ) : null}
      </Box>
    );
  },
);
