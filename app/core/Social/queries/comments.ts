import { getSocialScope } from '../session';

export const pendingPostsKey = (scope = getSocialScope()) =>
  [...scope, 'pendingPosts'] as const;
