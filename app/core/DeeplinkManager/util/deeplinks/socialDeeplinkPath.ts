import { ACTIONS } from '../../../../constants/deeplinks';

export const SOCIAL_PROFILE_SUBPATH = 'profile';
export const SOCIAL_PROFILE_POSITION_SUBPATH = 'profile/position';
export const SOCIAL_POST_SUBPATH = 'post';
export const SOCIAL_POST_DECISION_SUBPATH = 'post/decision';

export type SocialDeeplinkTarget =
  | 'home'
  | 'trader'
  | 'position'
  | 'post'
  | 'post-page'
  | 'post-decision';

const normalizeSocialSubpath = (path: string): string => {
  const [pathname = ''] = path.split(/[?#]/, 1);
  const subpath = pathname.replace(/^\/+|\/+$/g, '');
  const lowerSubpath = subpath.toLowerCase();
  if (lowerSubpath === ACTIONS.SOCIAL) {
    return '';
  }
  if (lowerSubpath.startsWith(`${ACTIONS.SOCIAL}/`)) {
    return subpath.slice(ACTIONS.SOCIAL.length + 1);
  }
  return subpath;
};

/** Returns the case-preserving comment ID from a shared post link. */
export const parseSocialPostCommentId = (path: string): string | undefined => {
  const match = /^post\/([^/]+)$/i.exec(normalizeSocialSubpath(path));
  if (!match) {
    return undefined;
  }

  try {
    const commentId = decodeURIComponent(match[1]);
    if (
      commentId.trim() &&
      !/[/\\\s]/u.test(commentId) &&
      !['decision', '.', '..'].includes(commentId.toLowerCase())
    ) {
      return commentId;
    }
  } catch {
    // An invalid percent escape is not a post ID.
  }
  return undefined;
};

/**
 * Classifies a Social universal-link path.
 *
 * Accepts the full pathname (`/social/profile`) or the remainder after the
 * `social` action (`/profile`, `/profile/position?positionId=`, `?tab=trending`).
 * An empty or unrecognized subpath is Social home.
 */
export const resolveSocialDeeplinkTarget = (
  path: string,
): SocialDeeplinkTarget => {
  const normalized = normalizeSocialSubpath(path).toLowerCase();

  if (normalized === SOCIAL_PROFILE_POSITION_SUBPATH) {
    return 'position';
  }
  if (normalized === SOCIAL_PROFILE_SUBPATH) {
    return 'trader';
  }
  if (normalized === SOCIAL_POST_DECISION_SUBPATH) {
    return 'post-decision';
  }
  if (normalized === SOCIAL_POST_SUBPATH) {
    return 'post';
  }
  if (parseSocialPostCommentId(path)) {
    return 'post-page';
  }
  return 'home';
};

/**
 * Reads the `traderId` query parameter from a Social action path.
 * Any `#fragment` is ignored, so it never becomes part of the ID.
 */
export const parseSocialTraderIdParam = (
  actionPath: string,
): string | undefined => {
  const [pathWithoutFragment = ''] = actionPath.split('#', 1);
  const queryStart = pathWithoutFragment.indexOf('?');
  const query =
    queryStart === -1 ? '' : pathWithoutFragment.slice(queryStart + 1);
  const traderId = new URLSearchParams(query).get('traderId')?.trim();
  return traderId === '' ? undefined : traderId;
};
