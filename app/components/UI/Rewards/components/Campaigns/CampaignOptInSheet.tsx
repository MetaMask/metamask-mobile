import React, { useCallback, useState } from 'react';
import {
  BottomSheet,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconColor,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { type CampaignDto } from '../../../../../core/Engine/controllers/rewards-controller/types';
import { useOptInToCampaign } from '../../hooks/useOptInToCampaign';
import useRewardsToast from '../../hooks/useRewardsToast';
import { strings } from '../../../../../../locales/i18n';
import RewardsErrorBanner from '../RewardsErrorBanner';
import ContentfulRichText, {
  isDocument,
} from '../ContentfulRichText/ContentfulRichText';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';

interface CampaignOptInSheetProps {
  campaign: CampaignDto;
  onClose?: () => void;
  /** Optional sheet title. Defaults to the standard campaign opt-in i18n title. */
  title?: string;
  /** Optional typography treatment for campaign-specific legal disclosure. */
  legalTextVariant?: TextVariant;
  /** Optional classes for campaign-specific legal disclosure alignment/color. */
  legalBodyClassName?: string;
  /**
   * Optional custom opt-in handler. When provided, called instead of
   * `optInToCampaign(campaign.id)`. Treats `true` or `void` as success and
   * `false` / thrown errors as failure (error banner, sheet stays open).
   */
  onOptIn?: () => Promise<boolean | void>;
}

/**
 * Bottom sheet shown when a user taps a campaign tile they haven't opted into yet.
 * Shows the campaign title, a legal disclaimer with a tappable terms link, and an opt-in CTA.
 * Geo eligibility is enforced by the parent (CampaignOptInCta) before this sheet opens.
 */
const CampaignOptInSheet: React.FC<CampaignOptInSheetProps> = ({
  campaign,
  onClose,
  title,
  legalTextVariant = TextVariant.BodyMd,
  legalBodyClassName = 'text-center text-default',
  onOptIn,
}) => {
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { optInToCampaign, isOptingIn, optInError } = useOptInToCampaign();
  const { showToast, RewardsToastOptions } = useRewardsToast();
  const [isCustomOptingIn, setIsCustomOptingIn] = useState(false);
  const [customOptInError, setCustomOptInError] = useState<string | undefined>(
    undefined,
  );

  const isLoading = onOptIn ? isCustomOptingIn : isOptingIn;
  const displayedOptInError = onOptIn ? customOptInError : optInError;

  const trackOptInFailed = useCallback(
    (failureReason: string) => {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_FAILED)
          .addProperties({
            campaign_id: campaign.id,
            failure_reason: failureReason,
          })
          .build(),
      );
    },
    [trackEvent, createEventBuilder, campaign.id],
  );

  const handleOptIn = useCallback(async () => {
    try {
      if (onOptIn) {
        setIsCustomOptingIn(true);
        setCustomOptInError(undefined);
        try {
          const result = await onOptIn();
          if (result === false) {
            setCustomOptInError(
              strings('rewards.campaign_details.opt_in_error'),
            );
            trackOptInFailed('opt_in_rejected');
            return;
          }
        } catch (error) {
          const reason =
            error instanceof Error ? error.message : 'unknown_error';
          setCustomOptInError(
            error instanceof Error
              ? error.message
              : strings('rewards.campaign_details.opt_in_error'),
          );
          trackOptInFailed(reason);
          return;
        } finally {
          setIsCustomOptingIn(false);
        }
      } else {
        const result = await optInToCampaign(campaign.id);
        if (!result?.optedIn) {
          trackOptInFailed('not_opted_in');
          return;
        }
      }

      trackEvent(
        createEventBuilder(MetaMetricsEvents.REWARDS_CAMPAIGN_OPT_IN_COMPLETED)
          .addProperties({ campaign_id: campaign.id })
          .build(),
      );
      showToast(
        RewardsToastOptions.success(
          strings('rewards.campaign.opt_in_success_toast'),
        ),
      );
      onClose?.();
    } catch (error) {
      // Default path: error is handled by useOptInToCampaign; sheet stays open.
      const reason = error instanceof Error ? error.message : 'unknown_error';
      trackOptInFailed(reason);
      setIsCustomOptingIn(false);
    }
  }, [
    onOptIn,
    optInToCampaign,
    campaign.id,
    trackEvent,
    createEventBuilder,
    trackOptInFailed,
    showToast,
    RewardsToastOptions,
    onClose,
  ]);

  return (
    <BottomSheet onClose={onClose}>
      <Box twClassName="px-4 pb-4">
        {/* Header: centered title + close button */}
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          twClassName="mb-6"
        >
          {/* Left spacer to balance the close button */}
          <Box twClassName="w-10" />
          <Box
            twClassName="flex-1 items-center"
            justifyContent={BoxJustifyContent.Center}
          >
            <Text
              variant={TextVariant.HeadingSm}
              fontWeight={FontWeight.Bold}
              testID="campaign-opt-in-sheet-title"
            >
              {title ?? strings('rewards.campaign.opt_in_sheet_title')}
            </Text>
          </Box>
          <ButtonIcon
            iconName={IconName.Close}
            iconProps={{ color: IconColor.IconDefault }}
            onPress={onClose}
            testID="campaign-opt-in-sheet-close"
          />
        </Box>

        {/* Legal disclaimer – rich text from Contentful */}
        {isDocument(campaign.termsAndConditions) && (
          <Box twClassName="mb-6">
            <ContentfulRichText
              document={campaign.termsAndConditions}
              textVariant={legalTextVariant}
              bodyClassName={legalBodyClassName}
              testID="campaign-opt-in-sheet-description"
            />
          </Box>
        )}

        {displayedOptInError && (
          <Box twClassName="mb-4">
            <RewardsErrorBanner
              title={strings('rewards.campaign_details.opt_in_error')}
              description={displayedOptInError}
              testID="campaign-opt-in-error-banner"
            />
          </Box>
        )}

        {/* Opt-in CTA */}
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={handleOptIn}
          isLoading={isLoading}
          isDisabled={isLoading}
          twClassName="w-full"
          testID="campaign-opt-in-cta"
        >
          {strings('rewards.campaign.opt_in_cta')}
        </Button>
      </Box>
    </BottomSheet>
  );
};

export default CampaignOptInSheet;
