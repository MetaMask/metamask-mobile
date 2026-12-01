import { useCallback, useContext } from 'react';
import { Platform, Share, type ShareContent } from 'react-native';
import { strings } from '../../../../../../../locales/i18n';
import { IconName } from '../../../../../../component-library/components/Icons/Icon';
import {
  ToastContext,
  ToastVariants,
} from '../../../../../../component-library/components/Toast';
import type { ToastOptions } from '../../../../../../component-library/components/Toast/Toast.types';
import { useTheme } from '../../../../../../util/theme';
import type { PredictEntityId, PredictVenueId } from '../../../types';

export const COPY_TO_PASTEBOARD_ACTIVITY =
  'com.apple.UIKit.activity.CopyToPasteboard';

export const PREDICT_EVENT_SHARE_MESSAGE =
  'Check out this prediction market on MetaMask:';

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
export const buildPredictEventShareContent = (
  url: string,
  platformOS: typeof Platform.OS = Platform.OS,
): ShareContent =>
  platformOS === 'ios'
    ? {
        url,
        message: PREDICT_EVENT_SHARE_MESSAGE,
      }
    : {
        message: `${PREDICT_EVENT_SHARE_MESSAGE}\n\n${url}`,
      };

/** Builds the ToastOptions payload for the "copied to clipboard" share feedback. */
export const buildEventShareCopiedToastOptions = ({
  label,
  successColor,
}: {
  label: string;
  successColor: string;
}): ToastOptions => ({
  variant: ToastVariants.Icon,
  labelOptions: [{ label, isBold: true }],
  iconName: IconName.Confirmation,
  backgroundColor: 'transparent',
  iconColor: successColor,
  hasNoTimeout: false,
});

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
  const { toastRef } = useContext(ToastContext);
  const { colors } = useTheme();

  const shareEvent = useCallback(async (): Promise<void> => {
    try {
      const url = buildPredictEventShareUrl(venueId, eventId);
      const result = await Share.share(buildPredictEventShareContent(url), {});
      if (
        result.action === Share.sharedAction &&
        result.activityType === COPY_TO_PASTEBOARD_ACTIVITY
      ) {
        toastRef?.current?.showToast(
          buildEventShareCopiedToastOptions({
            label: strings('predict.toasts.copied_to_clipboard'),
            successColor: colors.success.default,
          }),
        );
      }
    } catch {
      // Native share errors stay silent, matching Legacy Predict share.
    }
  }, [colors.success.default, eventId, toastRef, venueId]);

  const handleSharePress = useCallback((): void => {
    shareEvent().catch(() => undefined);
  }, [shareEvent]);

  return { handleSharePress };
};
