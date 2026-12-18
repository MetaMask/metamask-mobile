import {
  parseSocialPostCommentId,
  parseSocialTraderIdParam,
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

describe('parseSocialTraderIdParam', () => {
  it.each([
    ['/social/profile?traderId=trader-1', 'trader-1'],
    ['/profile?traderId=%20trader-2%20', 'trader-2'],
    ['/social/profile?traderId=trader-3#preview', 'trader-3'],
    ['/post/comment-1?traderId=trader-4#preview', 'trader-4'],
    ['/social/profile?tab=trending&traderId=trader-5', 'trader-5'],
  ])('reads the trader ID from %s', (path, traderId) => {
    expect(parseSocialTraderIdParam(path)).toBe(traderId);
  });

  it.each([
    '/social/profile',
    '/social/profile?traderId=',
    '/social/profile?traderId=%20%20',
    '/social/profile#traderId=trader-6',
  ])('returns undefined for %s', (path) => {
    expect(parseSocialTraderIdParam(path)).toBeUndefined();
  });
});
