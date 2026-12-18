import AppConstants from '#app/core/AppConstants';
import { getSocialScope, isSocialReady } from '#app/core/Social';
import {
  createProfileSummary,
  mockSocialOpenPosition,
} from '#app/core/Social/testUtils';
import { CV_SOCIAL_PROFILE } from '../presets/socialLeaderboard';
import { restoreFetchPath, stubFetchPath } from './fetchStub';
import {
  clearLeaderboardApiMock,
  getLeaderboardMessengerSpy,
  setupLeaderboardApiMock,
} from './socialLeaderboard';

const origin = AppConstants.SOCIAL_API_URL;
const followingPath = '/api/v1/users/me/following';

describe('Social HTTP fixtures', () => {
  afterEach(() => {
    clearLeaderboardApiMock();
    restoreFetchPath(origin, followingPath);
  });

  it('shares following failures across the messenger and HTTP without seeded follows', async () => {
    setupLeaderboardApiMock({ followingFailuresBeforeSuccess: 1 });

    const first = getLeaderboardMessengerSpy()('SocialService:fetchFollowing');
    await expect(first).rejects.toThrow('Following unavailable');
    const second = await fetch(origin + followingPath);

    expect(second.status).toBe(200);
  });

  it('preserves pending one-off responses when restoring the shared messenger', () => {
    const call = getLeaderboardMessengerSpy();
    const original = call.getMockImplementation();
    try {
      call.mockImplementation(() => 'base').mockReturnValueOnce('queued');

      setupLeaderboardApiMock();
      clearLeaderboardApiMock();

      expect(call('unrelated')).toBe('queued');
      expect(call('unrelated')).toBe('base');
    } finally {
      call.mockReset();
      if (original) call.mockImplementation(original);
    }
  });

  it('keeps subsequent following reads consistent with writes for the test viewer', async () => {
    const { profileId } = createProfileSummary();
    const observe = setupLeaderboardApiMock();
    const url = `${origin}/api/v1/users/me/follows`;

    await fetch(url, {
      method: 'PUT',
      body: JSON.stringify({ targets: [profileId] }),
    });
    const added = await fetch(origin + followingPath);
    await fetch(`${url}?targets=${profileId}`, { method: 'DELETE' });
    const removed = await fetch(origin + followingPath);

    expect(isSocialReady()).toBe(true);
    expect(getSocialScope().profileId).toBe(CV_SOCIAL_PROFILE.profileId);
    expect(observe).toHaveBeenCalledWith({
      method: 'PUT',
      url,
      body: { targets: [profileId] },
    });
    await expect(added.json()).resolves.toMatchObject({
      following: [{ profileId }],
      count: 1,
    });
    await expect(removed.json()).resolves.toEqual({
      following: [],
      count: 0,
      cursor: null,
    });
  });

  it('keeps an exact-path override active after the domain mock is cleared', async () => {
    const observe = setupLeaderboardApiMock();
    stubFetchPath(origin, followingPath, {}, 403);

    const first = await fetch(origin + followingPath);
    clearLeaderboardApiMock();
    const second = await fetch(origin + followingPath);

    expect(first.status).toBe(403);
    expect(second.status).toBe(403);
    expect(observe).not.toHaveBeenCalled();
  });

  it('models delayed indexing only on the open positions route', async () => {
    const position = mockSocialOpenPosition();
    setupLeaderboardApiMock({ openPositionsByFetch: [[], [position]] });
    const url = `${origin}/api/v2/traders/viewer/positions/open`;

    const first = await fetch(url);
    const closed = await fetch(
      `${origin}/api/v1/traders/viewer/positions/closed`,
    );
    const indexed = await fetch(url);

    await expect(first.json()).resolves.toMatchObject({ positions: [] });
    await expect(closed.json()).resolves.toEqual({
      positions: [],
      pagination: { hasMore: false },
    });
    await expect(indexed.json()).resolves.toMatchObject({
      positions: [position],
    });
  });
});
