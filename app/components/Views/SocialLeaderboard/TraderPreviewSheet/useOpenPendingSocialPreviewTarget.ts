import { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import { openSharedPositionOnProfile } from '../../../../core/DeeplinkManager/handlers/legacy/socialPositionSheetDeeplink';
import { releaseAnsweredReferralCode } from '../../../../reducers/rewardsMoney';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import {
  getRegisterRefereeErrorTitle,
  getRegisterRefereeRefusalReason,
  type ReferralRefusalReason,
} from '../../../UI/Rewards/hooks/useAcceptMoneyReferralCode';
import { useRegisterMoneyReferee } from '../../../UI/Rewards/hooks/useRegisterMoneyReferee';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import { takePendingSocialPreviewTarget } from './pendingSocialPreviewTarget';

const LOG_PREFIX = '[useOpenPendingSocialPreviewTarget]';

/**
 * Refusals a later attempt can get past. The code is offered again when its
 * link is reopened. Every other refusal is final for this profile.
 */
const RETRYABLE_REFUSAL_REASONS: ReadonlySet<ReferralRefusalReason> = new Set([
  'registration_failed',
  'rate_limited',
]);

/**
 * For Social onboarding exits. When onboarding was started from the trader
 * preview, returns a function that leaves onboarding, opens the profile or
 * position the link pointed to, and registers the referral code the user
 * agreed to accept. The user follows the trader from the profile themselves.
 *
 * The returned function reports `false` when there is no link to open, so the
 * caller runs its usual exit.
 */
export const useOpenPendingSocialPreviewTarget = (): ((
  navigation: Pick<AppNavigationProp, 'navigate' | 'goBack'>,
) => boolean) => {
  const dispatch = useDispatch();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const registerReferee = useRegisterMoneyReferee();

  const trackReferral = useCallback(
    (
      referralCode: string,
      properties:
        | { interaction_type: 'accepted' }
        | {
            interaction_type: 'refused';
            refusal_reason: ReferralRefusalReason;
          },
    ) => {
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
        )
          .addProperties({
            referral_code: referralCode,
            entry_type: 'deeplink',
            ...properties,
          })
          .build(),
      );
    },
    [createEventBuilder, trackEvent],
  );

  const showReferralFailed = useCallback((description: string) => {
    toast({
      severity: ToastSeverity.Danger,
      title: strings('social_leaderboard.trader_preview.referral_failed'),
      description,
      showCloseButton: false,
    });
  }, []);

  const acceptReferral = useCallback(
    async (referralCode: string) => {
      const result = await registerReferee(referralCode);
      if (result.status === 'accepted') {
        trackReferral(referralCode, { interaction_type: 'accepted' });
        toast({
          severity: ToastSeverity.Success,
          title: strings('social_leaderboard.trader_preview.referral_accepted'),
          showCloseButton: false,
        });
        return;
      }

      const refusalReason =
        result.status === 'invalid'
          ? 'invalid_code'
          : getRegisterRefereeRefusalReason(result.error);
      DevLogger.log(`${LOG_PREFIX} Failed to accept the referral:`, {
        referralCode,
        refusalReason,
      });
      trackReferral(referralCode, {
        interaction_type: 'refused',
        refusal_reason: refusalReason,
      });
      if (RETRYABLE_REFUSAL_REASONS.has(refusalReason)) {
        dispatch(releaseAnsweredReferralCode(referralCode));
      }
      showReferralFailed(
        result.status === 'invalid'
          ? result.message
          : getRegisterRefereeErrorTitle(result.error),
      );
    },
    [dispatch, registerReferee, showReferralFailed, trackReferral],
  );

  return useCallback(
    (navigation) => {
      const target = takePendingSocialPreviewTarget('onboarding');
      if (!target) {
        return false;
      }
      // Leave onboarding first, so back from the profile returns to Home.
      navigation.goBack();
      if (target.kind === 'position') {
        openSharedPositionOnProfile(target.positionId, target.traderId);
      } else {
        navigateToSocialV1Profile(navigation, {
          traderId: target.traderId,
          source: 'deep_link',
        });
      }
      if (target.referralCode) {
        acceptReferral(target.referralCode).catch(() => undefined);
      }
      return true;
    },
    [acceptReferral],
  );
};
