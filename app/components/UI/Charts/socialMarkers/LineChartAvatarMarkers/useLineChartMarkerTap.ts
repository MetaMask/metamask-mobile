import { useCallback, useMemo, useRef, useState } from 'react';
import {
  hitTestLineAvatarMarkers,
  type LineAvatarMarkerGroup,
} from './groupLineAvatarMarkers';
import { createMarkerTapGate, type MarkerTapGate } from './createMarkerTapGate';

export interface LineChartMarkerTap {
  /** Stable gate for the chart PanResponder (see {@link MarkerTapGate}). */
  gate: MarkerTapGate;
  /** Pass to `LineChartAvatarMarkers` so taps hit-test the drawn faces. */
  onGroupsChange: (groups: LineAvatarMarkerGroup[]) => void;
  /** Call on release: fires `onPress` when the gesture was a marker tap. */
  release: () => void;
}

/**
 * Glue between the line chart's PanResponder and `LineChartAvatarMarkers`.
 * Keeps the drawn groups and the latest `onPress` in refs, so the gate never
 * changes identity and the PanResponder (created once) can hold it.
 */
export function useLineChartMarkerTap(
  onPress: ((ids: string[]) => void) | undefined,
): LineChartMarkerTap {
  const groupsRef = useRef<LineAvatarMarkerGroup[]>([]);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  const [gate] = useState(() =>
    createMarkerTapGate((x, y) => {
      if (!onPressRef.current) return null;
      return hitTestLineAvatarMarkers(groupsRef.current, x, y)?.ids ?? null;
    }),
  );

  const onGroupsChange = useCallback((groups: LineAvatarMarkerGroup[]) => {
    groupsRef.current = groups;
  }, []);

  const release = useCallback(() => {
    const ids = gate.end();
    if (ids) onPressRef.current?.(ids);
  }, [gate]);

  return useMemo(
    () => ({ gate, onGroupsChange, release }),
    [gate, onGroupsChange, release],
  );
}
