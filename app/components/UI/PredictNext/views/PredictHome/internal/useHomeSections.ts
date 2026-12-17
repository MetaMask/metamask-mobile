import { useMemo } from 'react';
import { useWindowBoundaryTick } from '../../../events/window/useWindowBoundaryTick';
import type { PredictEvent, PredictHomeSection } from '../../../types';
import {
  getTrendingWindowEvents,
  selectHomeSections,
  type HomeFeedReadEvents,
  type HomeSections,
} from './homeSections';

const NO_EVENTS: readonly PredictEvent[] = [];

/**
 * Home's sections, chosen from `reads` (see `selectHomeSections`). Rows are
 * chosen once per Feed read, so their order is the reads' snapshot: a Game
 * that goes live through streamed data keeps its place until the next Feed
 * read.
 *
 * Up/Down windows are judged at each Feed read and at each window boundary:
 * one timer (`useWindowBoundaryTick`) fires when the next window in Live
 * now's reads opens, or when a closed window's grace ends. So a refetch that
 * returns the same data (React Query keeps the same object) cannot keep a
 * closed window next to its open successor, or a lone closed window past its
 * grace.
 */
export const useHomeSections = <TRead extends HomeFeedReadEvents>(
  sections: readonly PredictHomeSection[],
  reads: readonly TRead[],
  isConstrained: boolean,
  isUpDownEnabled: boolean,
): HomeSections<TRead> => {
  const windowEvents = useMemo(
    () =>
      isUpDownEnabled ? getTrendingWindowEvents(sections, reads) : NO_EVENTS,
    [isUpDownEnabled, sections, reads],
  );
  const windowTickMs = useWindowBoundaryTick(windowEvents);
  return useMemo(
    () =>
      selectHomeSections(sections, reads, isConstrained, {
        isEnabled: isUpDownEnabled,
        nowMs: Math.max(windowTickMs, Date.now()),
      }),
    [sections, reads, isConstrained, isUpDownEnabled, windowTickMs],
  );
};
