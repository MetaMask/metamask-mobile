import { createSocialFeedSession } from './socialFeedSession';

describe('createSocialFeedSession', () => {
  it('reports the session id, elapsed seconds and scroll count', () => {
    let now = 1_000;
    const session = createSocialFeedSession(
      () => now,
      () => 'session-1',
    );

    session.recordScroll();
    now += 7_600;

    expect(session.snapshot(true)).toEqual({
      session_id: 'session-1',
      session_time_in_feed: 8,
      scroll_count: 1,
      is_session_end: true,
    });
  });

  it('starts at zero time and zero scrolls', () => {
    const session = createSocialFeedSession(
      () => 5_000,
      () => 'session-2',
    );

    expect(session.snapshot(false)).toEqual({
      session_id: 'session-2',
      session_time_in_feed: 0,
      scroll_count: 0,
      is_session_end: false,
    });
  });

  it('keeps one session id across snapshots', () => {
    let nextId = 0;
    const session = createSocialFeedSession(
      () => 0,
      () => `id-${++nextId}`,
    );

    expect(session.snapshot(false).session_id).toBe('id-1');
    expect(session.snapshot(true).session_id).toBe('id-1');
    expect(nextId).toBe(1);
  });
});
