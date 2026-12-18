import { handleSocialUrl } from '../handleSocialUrl';
import { handleSocialLeaderboardUrl } from '../handleSocialLeaderboardUrl';
import { handleSocialPostDecisionUrl } from '../handleSocialPostDecisionUrl';
import { handleSocialPostPageUrl } from '../handleSocialPostPageUrl';
import { handleSocialPostUrl } from '../handleSocialPostUrl';
import { handleSocialTraderPositionUrl } from '../handleSocialTraderPositionUrl';
import { handleSocialTraderUrl } from '../handleSocialTraderUrl';

jest.mock('../handleSocialLeaderboardUrl', () => ({
  handleSocialLeaderboardUrl: jest.fn(),
}));
jest.mock('../handleSocialPostUrl', () => ({
  handleSocialPostUrl: jest.fn(),
}));
jest.mock('../handleSocialPostDecisionUrl', () => ({
  handleSocialPostDecisionUrl: jest.fn(),
}));
jest.mock('../handleSocialPostPageUrl', () => ({
  handleSocialPostPageUrl: jest.fn(),
}));
jest.mock('../handleSocialTraderPositionUrl', () => ({
  handleSocialTraderPositionUrl: jest.fn(),
}));
jest.mock('../handleSocialTraderUrl', () => ({
  handleSocialTraderUrl: jest.fn(),
}));
jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({ log: jest.fn() }));

describe('handleSocialUrl', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes /social/post to the post handler', () => {
    const actionPath = '/social/post?positionId=position-1&traderId=trader-1';

    handleSocialUrl({ actionPath });

    expect(handleSocialPostUrl).toHaveBeenCalledWith({ actionPath });
    expect(handleSocialPostPageUrl).not.toHaveBeenCalled();
    expect(handleSocialTraderPositionUrl).not.toHaveBeenCalled();
    expect(handleSocialLeaderboardUrl).not.toHaveBeenCalled();
  });

  it('routes /social/post/decision to the decision handler, not the post handler', () => {
    const actionPath =
      '/social/post/decision?handle=alphawhale&text=hello&reason=spam';

    handleSocialUrl({ actionPath });

    expect(handleSocialPostDecisionUrl).toHaveBeenCalledWith({ actionPath });
    expect(handleSocialPostPageUrl).not.toHaveBeenCalled();
    expect(handleSocialPostUrl).not.toHaveBeenCalled();
    expect(handleSocialLeaderboardUrl).not.toHaveBeenCalled();
  });

  it('routes a shared post to the post page handler with the cold-start context', () => {
    const actionPath = '/post/81fe2047-87cc-460e-ad3e-d1768d34e165';

    handleSocialUrl({ actionPath, isColdStart: true });

    expect(handleSocialPostPageUrl).toHaveBeenCalledWith({
      actionPath,
      isColdStart: true,
    });
    expect(handleSocialPostUrl).not.toHaveBeenCalled();
    expect(handleSocialPostDecisionUrl).not.toHaveBeenCalled();
  });

  it('routes /social/profile/position to the position handler', () => {
    const actionPath =
      '/social/profile/position?positionId=position-1&traderId=trader-1';

    handleSocialUrl({ actionPath });

    expect(handleSocialTraderPositionUrl).toHaveBeenCalledWith({ actionPath });
    expect(handleSocialPostUrl).not.toHaveBeenCalled();
  });

  it('routes /social/profile to the trader handler', () => {
    const actionPath = '/social/profile?traderId=trader-1';

    handleSocialUrl({ actionPath });

    expect(handleSocialTraderUrl).toHaveBeenCalledWith({ actionPath });
    expect(handleSocialPostUrl).not.toHaveBeenCalled();
  });

  it('falls back to the leaderboard for an unrecognized subpath', () => {
    const actionPath = '/social/posts';

    handleSocialUrl({ actionPath });

    expect(handleSocialLeaderboardUrl).toHaveBeenCalledWith({ actionPath });
    expect(handleSocialPostUrl).not.toHaveBeenCalled();
  });
});
