import {
  parseSocialPostCommentId,
  resolveSocialDeeplinkTarget,
} from './socialDeeplinkPath';

describe('resolveSocialDeeplinkTarget', () => {
  it.each([
    ['/social', 'home'],
    ['?tab=following', 'home'],
    ['/social/profile?traderId=trader-1', 'trader'],
    ['/profile?traderId=trader-1', 'trader'],
    ['/profile/position?positionId=position-1&traderId=trader-1', 'position'],
    ['/social/post?positionId=position-1&traderId=trader-1', 'post'],
    ['/post?positionId=position-1&traderId=trader-1', 'post'],
    ['/Social/Post/', 'post'],
    ['/social/post/decision?handle=alphawhale', 'post-decision'],
    ['/post/decision?handle=alphawhale', 'post-decision'],
    ['/Social/Post/Decision/', 'post-decision'],
    ['/social/post/81fe2047-87cc-460e-ad3e-d1768d34e165', 'post-page'],
    ['/Post/Case-Sensitive?traderId=trader-1', 'post-page'],
    ['/social/post/decision/extra', 'home'],
    ['/social/post/%64ecision', 'home'],
    ['/social/post//extra', 'home'],
    ['/social/post/comment%2Fextra', 'home'],
    ['/social/post/%ZZ', 'home'],
    ['/social/posts', 'home'],
    ['/social/trader?traderId=trader-1', 'home'],
    ['/social/feed', 'home'],
    ['/Social/Profile/', 'trader'],
  ])('classifies %s as %s', (path, target) => {
    expect(resolveSocialDeeplinkTarget(path)).toBe(target);
  });
});

describe('parseSocialPostCommentId', () => {
  it('decodes the comment ID once without lowercasing it', () => {
    const path = '/Social/Post/ABC%2Ddef/?traderId=trader-1#preview';

    const commentId = parseSocialPostCommentId(path);

    expect(commentId).toBe('ABC-def');
  });

  it.each(['/post', '/post/decision', '/post/%20'])(
    'does not parse a comment ID from %s',
    (path) => {
      const commentId = parseSocialPostCommentId(path);

      expect(commentId).toBeUndefined();
    },
  );
});
