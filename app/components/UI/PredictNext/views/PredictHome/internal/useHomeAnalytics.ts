import { useCallback, useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { usePredictAnalytics } from '../../../analytics';
import type { PredictFeedInteractionType } from '../../../analytics/discovery';
import { markPredictSessionView } from '../../../analytics/predictSession';
import type { PredictEventOwnProperties } from '../../../analytics/sharedProperties';

/** A Home section must stay on screen this long to count as viewed. */
export const HOME_SECTION_VIEW_DWELL_MS = 500;

/** Sends one Predict Feed Interacted from Home or a Feed Screen. */
export const useTrackFeedInteraction = () => {
  const { trackEvent } = usePredictAnalytics();
  return useCallback(
    (
      interactionType: PredictFeedInteractionType,
      properties: PredictEventOwnProperties = {},
    ) =>
      trackEvent(MetaMetricsEvents.PREDICT_FEED_INTERACTED, {
        interaction_type: interactionType,
        ...properties,
      }),
    [trackEvent],
  );
};

/**
 * Sends Predict Home Viewed once each time Home comes into view, including on
 * return, as soon as its sections have settled. `getProperties` is read when
 * the event is sent, so live updates before then re-render nothing here.
 */
export const useHomeViewed = (
  isSettled: boolean,
  getProperties: () => PredictEventOwnProperties,
) => {
  const { trackEvent } = usePredictAnalytics();
  const isFocused = useIsFocused();
  const isReportedRef = useRef(false);
  const getPropertiesRef = useRef(getProperties);
  getPropertiesRef.current = getProperties;

  useEffect(() => {
    if (!isFocused) {
      isReportedRef.current = false;
      return;
    }
    if (!isSettled || isReportedRef.current) {
      return;
    }
    isReportedRef.current = true;
    trackEvent(MetaMetricsEvents.PREDICT_HOME_VIEWED, {
      ...getPropertiesRef.current(),
      is_session_start: markPredictSessionView(),
    });
  }, [isFocused, isSettled, trackEvent]);
};

/**
 * Reports each Home section once per visit to Home (each focus) after it has
 * stayed in view with content for {@link HOME_SECTION_VIEW_DWELL_MS}. A section
 * counts as in view before it is measured, so the dwell drops sections that
 * layout then puts off screen.
 */
export const useHomeSectionViews = (
  viewableKeys: readonly string[],
  onViewed: (key: string) => void,
) => {
  const isFocused = useIsFocused();
  const viewedRef = useRef(new Set<string>());
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const onViewedRef = useRef(onViewed);
  onViewedRef.current = onViewed;

  useEffect(() => {
    const timers = timersRef.current;
    if (!isFocused) {
      viewedRef.current.clear();
      timers.forEach(clearTimeout);
      timers.clear();
      return;
    }
    const viewable = new Set(viewableKeys);
    timers.forEach((timer, key) => {
      if (!viewable.has(key)) {
        clearTimeout(timer);
        timers.delete(key);
      }
    });
    viewable.forEach((key) => {
      if (viewedRef.current.has(key) || timers.has(key)) {
        return;
      }
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key);
          viewedRef.current.add(key);
          onViewedRef.current(key);
        }, HOME_SECTION_VIEW_DWELL_MS),
      );
    });
  }, [isFocused, viewableKeys]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);
};

/** A Home section as analytics reads it. */
export interface HomeAnalyticsSection {
  kind: string;
  key: string;
  events?: readonly unknown[];
  isLoading?: boolean;
}

/**
 * `sections_rendered`: the keys of the sections showing content, in display
 * order. Categories count when it has chips; the other sections when they
 * show at least one Event.
 */
export const getRenderedHomeSections = (
  sections: readonly HomeAnalyticsSection[],
  hasCategories: boolean,
): string[] =>
  sections
    .filter((section) =>
      section.kind === 'categories'
        ? hasCategories
        : (section.events?.length ?? 0) > 0,
    )
    .map((section) => section.key);

/** `section_id` and `section_kind` of a Home section. */
export const getHomeSectionProperties = (
  section: HomeAnalyticsSection & { feed?: string },
): PredictEventOwnProperties => ({
  section_id: section.key,
  section_kind: section.kind,
  feed_id: section.feed,
});
