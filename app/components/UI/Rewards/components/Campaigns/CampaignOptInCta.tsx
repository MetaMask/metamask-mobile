import React, { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonVariant,
  ButtonSize,
  IconName,
} from '@metamask/design-system-react-native';
import type { CampaignDto } from '../../../../../core/Engine/controllers/rewards-controller/types';
import type { UseGetCampaignParticipantStatusResult } from '../../hooks/useGetCampaignParticipantStatus';
import { selectProfileControllerProfile } from '../../../../../selectors/profileController';
import { selectSocialLeaderboardEnabled } from '../../../../../selectors/featureFlagController/socialLeaderboard';
import { useOpenSocialPostComposer } from '../../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer';
import CampaignOptInSheet from './CampaignOptInSheet';
import { getCampaignStatus } from './CampaignTile.utils';
import { strings } from '../../../../../../locales/i18n';
import useCampaignGeoRestriction from '../../hooks/useCampaignGeoRestriction';
import useRewardsToast from '../../hooks/useRewardsToast';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';

/**
 * Social V1 treatment plus a campaign that requires a profile, and this user
 * does not have one yet. Other arms keep the existing opt-in path.
 */
export const shouldOpenSocialTabBeforeCampaignOptIn = ({
  isSocialV1Enabled,
  socialProfileRequired,
  hasSocialProfile,
}: {
  isSocialV1Enabled: boolean;
  socialProfileRequired?: boolean;
  hasSocialProfile: boolean;
}): boolean =>
  isSocialV1Enabled && socialProfileRequired === true && !hasSocialProfile;

export const CAMPAIGN_CTA_TEST_IDS = {
  CTA_BUTTON: 'campaign-details-cta-button',
} as const;

interface CampaignOptInCtaProps {
  campaign: CampaignDto;
  participantStatus: Pick<
    UseGetCampaignParticipantStatusResult,
    'status' | 'isLoading'
  >;
  onJoinPress?: () => void;
  /** An optional set of country codes that are restricted independently of the campaign's `excludedRegions`. Checked before `excludedRegions`. When the user's country matches this list the CTA shows "Check eligibility" and a geo-locked toast instead of opening the opt-in sheet. */
  customRestrictedCountries?: Set<string>;
  /** When `true`, the user is geo-restricted because the underlying product feature is unavailable in their region. */
  isFeatureGeoRestricted?: boolean;
}

/**
 * General campaign opt-in CTA.
 * When the user is geo-restricted: shows an enabled "Check eligibility" button (lock icon) that fires a "not available in your region" toast.
 * Otherwise: shows a "Join Campaign" button that opens the opt-in sheet.
 * Returns null when the campaign is not active or the user is already opted in.
 */
const CampaignOptInCta: React.FC<CampaignOptInCtaProps> = ({
  campaign,
  participantStatus,
  onJoinPress,
  customRestrictedCountries,
  isFeatureGeoRestricted,
}) => {
  const [isOptInSheetOpen, setIsOptInSheetOpen] = useState(false);
  const { openComposer } = useOpenSocialPostComposer();
  const isSocialV1Enabled = useSelector(selectSocialLeaderboardEnabled);
  const hasSocialProfile = Boolean(
    useSelector(selectProfileControllerProfile)?.profileId,
  );
  const analytics = useAnalytics();
  const { showToast, RewardsToastOptions } = useRewardsToast();
  const { isGeoRestricted, isGeoLoading } = useCampaignGeoRestriction(
    campaign,
    customRestrictedCountries,
    isFeatureGeoRestricted,
  );

  const campaignStatus = getCampaignStatus(campaign);
  const isLoading = participantStatus.isLoading;
  const isOptedIn = participantStatus?.status?.optedIn === true;

  const isActive = !isLoading && campaignStatus === 'active';

  const handleGeoLockedPress = useCallback(() => {
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.REWARDS_PAGE_BUTTON_CLICKED)
        .addProperties({
          button_type: 'campaign_geo_locked',
          campaign_id: campaign.id,
        })
        .build(),
    );
    showToast(
      RewardsToastOptions.entriesClosed(
        strings('rewards.campaign.geo_locked_toast_title'),
        strings('rewards.campaign.geo_locked_toast_description'),
      ),
    );
  }, [analytics, campaign.id, showToast, RewardsToastOptions]);

  const opensSocialOnboarding = shouldOpenSocialTabBeforeCampaignOptIn({
    isSocialV1Enabled,
    socialProfileRequired: campaign.socialProfileRequired,
    hasSocialProfile,
  });

  if (!isActive || isOptedIn) {
    return null;
  }

  if (!isGeoLoading && isGeoRestricted) {
    return (
      <Box className="mb-2 p-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          startIconName={IconName.Lock}
          onPress={handleGeoLockedPress}
          testID={CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON}
        >
          {strings('rewards.campaign.geo_locked_cta')}
        </Button>
      </Box>
    );
  }

  return (
    <>
      <Box className="mb-2 p-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isGeoLoading}
          loadingText={strings('rewards.campaign.geo_loading')}
          onPress={() => {
            if (isGeoLoading) return;
            if (opensSocialOnboarding) {
              analytics.trackEvent(
                analytics
                  .createEventBuilder(
                    MetaMetricsEvents.REWARDS_PAGE_BUTTON_CLICKED,
                  )
                  .addProperties({
                    button_type: 'campaign_create_username',
                    campaign_id: campaign.id,
                  })
                  .build(),
              );
              openComposer();
              return;
            }
            if (onJoinPress) {
              onJoinPress();
            } else {
              analytics.trackEvent(
                analytics
                  .createEventBuilder(
                    MetaMetricsEvents.REWARDS_PAGE_BUTTON_CLICKED,
                  )
                  .addProperties({
                    button_type: 'campaign_join',
                    campaign_id: campaign.id,
                  })
                  .build(),
              );
            }
            setIsOptInSheetOpen(true);
          }}
          testID={CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON}
        >
          {opensSocialOnboarding
            ? strings('rewards.campaign.create_username')
            : strings('rewards.campaign_details.join_campaign')}
        </Button>
      </Box>

      {isOptInSheetOpen && (
        <CampaignOptInSheet
          campaign={campaign}
          onClose={() => setIsOptInSheetOpen(false)}
        />
      )}
    </>
  );
};

export default CampaignOptInCta;
