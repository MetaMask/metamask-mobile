import React from 'react';
import { useSelector } from 'react-redux';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import { selectUserLanguage } from '../../../../selectors/preferencesController';
import type { SocialFeedProps } from './SocialFeed.types';
import SocialFeedContent from './SocialFeedContent';
import SocialFeedVirtualized from './SocialFeedVirtualized';

export type {
  SocialFeedInlineRow,
  SocialFeedProps,
  SocialFeedRefreshHandle,
} from './SocialFeed.types';
export {
  SOCIAL_FEED_NEXT_PAGE_TEST_ID,
  SOCIAL_FEED_SENTINEL_TEST_ID,
} from './SocialFeedStates.testIds';

/**
 * Infinite social feed for one source, hidden while the social flag is off.
 *
 * `scrollMode="content"` (default) renders inside the host's scroll, for
 * embeds such as Perps and Token details. `scrollMode="virtualized"` owns a
 * list for full-screen tabs and is the only mode that streams realtime posts.
 */
const SocialFeed: React.FC<SocialFeedProps> = (props) => {
  const enabled = useSelector(selectSocialLeaderboardEnabled);
  const selectedUserLanguage = useSelector(selectUserLanguage);
  const userLanguage = props.userLanguage ?? selectedUserLanguage;
  if (!enabled) {
    return null;
  }
  return props.scrollMode === 'virtualized' ? (
    <SocialFeedVirtualized {...props} userLanguage={userLanguage} />
  ) : (
    <SocialFeedContent {...props} userLanguage={userLanguage} />
  );
};

export default SocialFeed;
