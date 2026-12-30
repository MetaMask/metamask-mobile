import { v4 as uuidv4 } from 'uuid';

export interface SocialFeedSessionSnapshot {
  session_id: string;
  session_time_in_feed: number;
  scroll_count: number;
  is_session_end: boolean;
}

export interface SocialFeedSession {
  recordScroll: () => void;
  snapshot: (isSessionEnd: boolean) => SocialFeedSessionSnapshot;
}

/**
 * One feed session. Time is measured from open; the caller ends the session
 * when the feed leaves the screen or the app backgrounds, so no pause state
 * is needed.
 */
export const createSocialFeedSession = (
  now: () => number = Date.now,
  createId: () => string = uuidv4,
): SocialFeedSession => {
  const sessionId = createId();
  const startedAt = now();
  let scrollCount = 0;

  return {
    recordScroll: () => {
      scrollCount += 1;
    },
    snapshot: (isSessionEnd) => ({
      session_id: sessionId,
      session_time_in_feed: Math.round((now() - startedAt) / 1000),
      scroll_count: scrollCount,
      is_session_end: isSessionEnd,
    }),
  };
};
