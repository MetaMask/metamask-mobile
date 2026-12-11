import { useCallback } from 'react';
import { Platform, Share, type ShareContent } from 'react-native';
import { strings } from '../../../../../../../locales/i18n';
import { showSuccessToast } from '../../../../Predict/utils/predictToasts';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { usePredictAnalytics } from '../../../analytics';
import type { PredictEntityId, PredictVenueId } from '../../../types';

export const COPY_TO_PASTEBOARD_ACTIVITY =
  'com.apple.UIKit.activity.CopyToPasteboard';

const EVENT_SHARE_MESSAGE = 'Check out this prediction market on MetaMask';

/**
 * Builds the Event deep link shared from PredictNext, matching the V1 link
 * vocabulary parsed by `parsePredictLink`.
 */
export const buildPredictEventShareUrl = (
  venueId: PredictVenueId,
  eventId: PredictEntityId,
): string =>
  `https://link.metamask.io/predict?venue=${encodeURIComponent(venueId)}&event=${encodeURIComponent(eventId)}&utm_source=user_shared`;

/**
 * Builds the platform-specific `Share.share` payload so the Event URL appears
 * once on each platform. iOS passes `url` and `message` as separate activity
 * items, so `message` omits the URL; Android ignores `url`, so the URL is
 * appended inside `message`.
 */
const buildPredictEventShareContent = (url: string): ShareContent =>
  Platform.OS === 'ios'
    ? {
        url,
        message: EVENT_SHARE_MESSAGE,
      }
    : {
        message: `${EVENT_SHARE_MESSAGE}:\n\n${url}`,
      };

/**
 * Shares a PredictNext Event via the native share sheet and shows the
 * copy-to-clipboard toast when the user copies the link on iOS.
 */
export const usePredictNextEventShare = ({
  venueId,
  eventId,
}: {
  venueId: PredictVenueId;
  eventId: PredictEntityId;
}): { handleSharePress: () => void } => {
  const { capture } = usePredictAnalytics();
  const shareEvent = useCallback(async (): Promise<void> => {
    // Predict Share: that a share happened, never what it said. The result
    // arrives after the sheet closes, so it keeps the visit as it started.
    const { trackEvent } = capture();
    const track = (
      status: 'initiated' | 'succeeded' | 'failed',
      shareChannel?: string,
    ) =>
      trackEvent(MetaMetricsEvents.PREDICT_SHARE, {
        status,
        share_type: 'event',
        event_id: eventId,
        share_channel: shareChannel,
      });
    track('initiated');
    try {
      const url = buildPredictEventShareUrl(venueId, eventId);
      const result = await Share.share(buildPredictEventShareContent(url), {});
      // A dismissed sheet is neither: it sends no result.
      if (result.action === Share.sharedAction) {
        track('succeeded', result.activityType ?? undefined);
      }
      if (
        result.action === Share.sharedAction &&
        result.activityType === COPY_TO_PASTEBOARD_ACTIVITY
      ) {
        showSuccessToast({
          title: strings('predict.toasts.copied_to_clipboard'),
        });
      }
    } catch {
      // Native share errors stay silent, matching Legacy Predict share.
      track('failed');
    }
  }, [capture, eventId, venueId]);

  const handleSharePress = useCallback((): void => {
    shareEvent().catch(() => undefined);
  }, [shareEvent]);

  return { handleSharePress };
};
