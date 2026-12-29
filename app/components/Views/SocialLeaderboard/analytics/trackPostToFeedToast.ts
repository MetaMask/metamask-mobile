import { MetaMetricsEvents } from '../../../../core/Analytics';
import { store } from '../../../../store';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import { analytics } from '../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { withSocialAppBuild } from './socialAppBuild';
import {
  SocialEvent,
  type SocialComposerEntry,
  type SocialEventSource,
  type SocialTradeType,
} from './socialEvents';

export const trackPostToFeedToast = ({
  composerEntry,
  source,
  tradeType,
  shareId,
  orderId,
  transactionHash,
}: {
  composerEntry: SocialComposerEntry;
  source?: SocialEventSource;
  /** Which kind of trade the toast belongs to. */
  tradeType: SocialTradeType;
  shareId: string;
  orderId?: string;
  transactionHash?: string;
}): void => {
  let socialEnabled = false;
  try {
    socialEnabled = selectSocialLeaderboardEnabled(store.getState());
  } catch {
    socialEnabled = false;
  }
  if (!socialEnabled) {
    return;
  }
  analytics.trackEvent(
    AnalyticsEventBuilder.createEventBuilder(
      MetaMetricsEvents.SOCIAL_UI_INTERACTION,
    )
      .addProperties(
        withSocialAppBuild({
          interaction_type: SocialEvent.Interaction.TAP,
          screen_name: SocialEvent.Screen.POST_TO_FEED_TOAST,
          composer_entry: composerEntry,
          trade_type: tradeType,
          share_id: shareId,
          ...(source ? { source } : {}),
          ...(orderId ? { order_id: orderId } : {}),
          ...(transactionHash ? { transaction_hash: transactionHash } : {}),
        }),
      )
      .build(),
  );
};
