import React, { useEffect } from 'react';
import { IconName } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import KycOnboardingError from '../../components/OnboardingError';

export const KycRejectedV2SelectorsIDs = {
  CONTAINER: 'kyc-rejected-container',
  BACK_BUTTON: 'kyc-rejected-back-button',
  CONTACT_SUPPORT_BUTTON: 'kyc-rejected-contact-support-button',
  RETRY_BUTTON: 'kyc-rejected-retry-button',
} as const;

type KycRejectedV2Action = 'contactSupport' | 'retry';

interface KycRejectedV2Props {
  /**
   * `contactSupport` is the terminal rejection action. `retry` re-enters
   * SumSub when the session KYC status is `retry`.
   */
  action: KycRejectedV2Action;
  onAction: () => void | Promise<void>;
  /**
   * Reports that the result was viewed. Nothing is reported without it, so
   * each product passes its own reporter (VBA passes `useTrackKycResultViewed`).
   * Pass a stable callback: it runs again whenever it changes.
   */
  onResultViewed?: () => void;
}

/**
 * Shown when VBA KYC is rejected, or when UKYC asked for a retry before the
 * provider flow was resubmitted. Rejection contacts support. A retryable
 * session re-enters identity verification.
 */
const KycRejectedV2 = ({
  action,
  onAction,
  onResultViewed,
}: KycRejectedV2Props) => {
  useEffect(() => {
    onResultViewed?.();
  }, [onResultViewed]);
  const isRetry = action === 'retry';

  return (
    <KycOnboardingError
      testID={KycRejectedV2SelectorsIDs.CONTAINER}
      backButtonTestID={KycRejectedV2SelectorsIDs.BACK_BUTTON}
      title={strings('kyc.kyc_rejected.title')}
      description={strings(
        isRetry
          ? 'kyc.kyc_rejected.retry_description'
          : 'kyc.kyc_rejected.description',
      )}
      items={[
        {
          id: 'identity-document',
          icon: IconName.Card,
          title: strings('kyc.kyc_rejected.identity_document_title'),
          description: strings(
            'kyc.kyc_rejected.identity_document_description',
          ),
        },
        {
          id: 'selfie',
          icon: IconName.FaceId,
          title: strings('kyc.kyc_rejected.selfie_title'),
          description: strings('kyc.kyc_rejected.selfie_description'),
        },
        {
          id: 'details',
          icon: IconName.UserCheck,
          title: strings('kyc.kyc_rejected.details_title'),
          description: strings('kyc.kyc_rejected.details_description'),
        },
      ]}
      primaryAction={{
        label: strings(
          isRetry ? 'kyc.kyc_rejected.retry_button' : 'kyc.kyc_rejected.button',
        ),
        onPress: onAction,
        testID: isRetry
          ? KycRejectedV2SelectorsIDs.RETRY_BUTTON
          : KycRejectedV2SelectorsIDs.CONTACT_SUPPORT_BUTTON,
      }}
    />
  );
};

export default KycRejectedV2;
