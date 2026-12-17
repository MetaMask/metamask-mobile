import { renderHook, waitFor } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { reportSocialServiceFailure } from '../../../../util/social/socialServiceTelemetry';
import { blockComment, blockProfile } from '../moderationApi';
import { useSocialModerationActions } from './useSocialModerationActions';

const mockEnsureSocialProfileOnboarding = jest.fn();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('../moderationApi', () => ({
  blockComment: jest.fn(),
  blockProfile: jest.fn(),
  invalidateBlockLists: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../../util/social/socialServiceTelemetry', () => ({
  reportSocialServiceFailure: jest.fn(),
}));

jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: () => ({ profileId: 'viewer', isLoading: false }),
  }),
);

jest.mock(
  '../../../Views/SocialLeaderboard/hooks/useRequireSocialProfileOnboarding',
  () => ({
    useRequireSocialProfileOnboarding: () => ({
      ensureSocialProfileOnboarding: mockEnsureSocialProfileOnboarding,
    }),
  }),
);

jest.mock('../../../Views/SocialLeaderboard/analytics', () => ({
  ...jest.requireActual('../../../Views/SocialLeaderboard/analytics'),
  useTrackSocialActionBlocked: () => jest.fn(),
}));

const mockToast = jest.mocked(toast);
const mockBlockComment = jest.mocked(blockComment);
const mockBlockProfile = jest.mocked(blockProfile);

const TARGET = {
  postId: 'post-1',
  authorId: 'author-1',
  authorHandle: 'alphawhale',
  commentId: 'comment-1',
};

const createUpdate = () => ({ apply: jest.fn(), revert: jest.fn() });

describe('useSocialModerationActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
    mockBlockComment.mockResolvedValue(undefined);
    mockBlockProfile.mockResolvedValue(undefined);
  });

  it('hides the post and confirms it with a plain toast', async () => {
    const update = createUpdate();
    const { result } = renderHook(() => useSocialModerationActions());

    result.current.hidePost(TARGET, update);

    expect(update.apply).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith({
      title: strings(
        'social_leaderboard.entry_options.post_hidden_confirmation',
      ),
      showCloseButton: false,
    });
    await waitFor(() => {
      expect(mockBlockComment).toHaveBeenCalledWith('comment-1');
    });
  });

  it('brings the post back with a danger toast when the request fails', async () => {
    mockBlockProfile.mockRejectedValue(new Error('network'));
    const update = createUpdate();
    const { result } = renderHook(() => useSocialModerationActions());

    result.current.blockUser(TARGET, update);

    await waitFor(() => {
      expect(update.revert).toHaveBeenCalledTimes(1);
    });
    expect(mockToast).toHaveBeenLastCalledWith({
      severity: ToastSeverity.Danger,
      title: strings('social_leaderboard.entry_options.action_failed'),
      showCloseButton: false,
    });
    expect(reportSocialServiceFailure).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ operation: 'block_user' }),
    );
  });

  it('does nothing until the viewer finishes social profile onboarding', () => {
    mockEnsureSocialProfileOnboarding.mockReturnValue(false);
    const update = createUpdate();
    const { result } = renderHook(() => useSocialModerationActions());

    result.current.report(TARGET, 'spam', update);

    expect(update.apply).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockBlockComment).not.toHaveBeenCalled();
  });
});
