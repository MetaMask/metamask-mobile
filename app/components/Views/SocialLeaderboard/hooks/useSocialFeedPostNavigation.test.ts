import { act, renderHook } from '@testing-library/react-native';
import Routes from '../../../../constants/navigation/Routes';
import { playSelection } from '../../../../util/haptics';
import { mockPerpFeedItem } from '../../../UI/SocialFeed/mocks/coreFeed.mock';
import { mockOpenPerpsFeedItem } from '../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import { useSocialFeedPostNavigation } from './useSocialFeedPostNavigation';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../MyProfileView/hooks', () => ({
  useMyProfile: () => ({ profile: null }),
}));

jest.mock('../../../../util/haptics', () => ({
  playSelection: jest.fn(async () => undefined),
}));

const buildPost = (
  overrides: Partial<SocialV1FeedPost> = {},
): SocialV1FeedPost => {
  const item = mockOpenPerpsFeedItem({
    id: 'post-with-position',
    author: {
      id: 'other-trader',
      username: 'other-trader',
      winRatePercent: 50,
      pnl30d: 50_000,
    },
  });
  return {
    id: 'post-with-position',
    item,
    authorHandle: item.author.username,
    timestampMs: item.timestamp,
    reactions: [],
    marketCapUsd: null,
    position: mockPerpFeedItem({ positionId: 'other-perp-position' }),
    ...overrides,
  };
};

describe('useSocialFeedPostNavigation', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('ignores a post without a position when its position is pressed', () => {
    const post = buildPost({ position: undefined });
    const { result } = renderHook(() =>
      useSocialFeedPostNavigation('social_trending'),
    );

    act(() => {
      result.current.onPositionPress(post);
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  type NavigationHook = ReturnType<typeof useSocialFeedPostNavigation>;
  type PressTrigger = (hook: NavigationHook, post: SocialV1FeedPost) => void;

  it.each<{ press: string; trigger: PressTrigger; route: string }>([
    {
      press: 'author',
      trigger: (hook, post): void => hook.onAuthorPress(post),
      route: Routes.SOCIAL.V1_PROFILE,
    },
    {
      press: 'position',
      trigger: (hook, post): void => hook.onPositionPress(post),
      route: Routes.SOCIAL.POSITION_SHEET,
    },
  ])(
    'navigates on a $press press when haptic feedback rejects',
    ({ trigger, route }) => {
      jest
        .mocked(playSelection)
        .mockRejectedValueOnce(new Error('haptics unavailable'));
      const post = buildPost();
      const { result } = renderHook(() =>
        useSocialFeedPostNavigation('social_trending'),
      );

      act(() => {
        trigger(result.current, post);
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate.mock.calls[0]?.[0]).toBe(route);
    },
  );
});
