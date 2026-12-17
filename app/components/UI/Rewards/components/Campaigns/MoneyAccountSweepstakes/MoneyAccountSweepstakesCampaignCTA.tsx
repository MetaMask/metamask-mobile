import React, { useCallback, useRef, useState } from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import type {
  CampaignDto,
  MoneyAccountSweepstakesLocalizedTextDto,
} from '../../../../../../core/Engine/controllers/rewards-controller/types';
import Routes from '../../../../../../constants/navigation/Routes';
import { ConfirmationLaunchSource } from '../../../../../Views/confirmations/components/confirm/confirm-component';
import useCampaignGeoRestriction from '../../../hooks/useCampaignGeoRestriction';
import { useHasActionableAddMoneyOptions } from '../../../hooks/useHasActionableAddMoneyOptions';
import { useMoneyAccountSweepstakesBinding } from '../../../hooks/useMoneyAccountSweepstakesBinding';
import { useMoneyAccountSweepstakesOptIn } from '../../../hooks/useMoneyAccountSweepstakesOptIn';
import { useMoneyAccountSweepstakesParticipation } from '../../../hooks/useMoneyAccountSweepstakesParticipation';
import useRewardsToast from '../../../hooks/useRewardsToast';
import type { MoneyAccountSweepstakesSeriesStatus } from '../../../utils/moneyAccountSweepstakesSeries';
import { strings } from '../../../../../../../locales/i18n';
import { selectProfileControllerProfile } from '../../../../../../selectors/profileController';
import { selectSocialLeaderboardEnabled } from '../../../../../../selectors/featureFlagController/socialLeaderboard';
import { useOpenSocialPostComposer } from '../../../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer';
import CampaignOptInSheet from '../CampaignOptInSheet';
import { CampaignOptInError } from '../../../../../../core/Engine/controllers/rewards-controller/services/rewards-data-service';
import { hasCampaignOptInRefusalMessage } from '../../../utils/campaignOptInErrorMessage';
import {
  CAMPAIGN_CTA_TEST_IDS,
  shouldOpenSocialTabBeforeCampaignOptIn,
} from '../CampaignOptInCta';

interface MoneyAccountSweepstakesCampaignCTAProps {
  campaign: CampaignDto;
  seriesStatus: MoneyAccountSweepstakesSeriesStatus | null;
  localizedText: MoneyAccountSweepstakesLocalizedTextDto;
  inline?: boolean;
}

const MoneyAccountSweepstakesCampaignCTA: React.FC<
  MoneyAccountSweepstakesCampaignCTAProps
> = ({ campaign, seriesStatus, localizedText, inline = false }) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { openComposer } = useOpenSocialPostComposer();
  const isSocialV1Enabled = useSelector(selectSocialLeaderboardEnabled);
  const hasSocialProfile = Boolean(
    useSelector(selectProfileControllerProfile)?.profileId,
  );
  const [isOptInSheetOpen, setIsOptInSheetOpen] = useState(false);
  // Toast after Add Money closes — Rewards toast sits under native modals.
  const pendingNoFundingToastRef = useRef(false);
  const { showToast, RewardsToastOptions } = useRewardsToast();
  const { isGeoRestricted, isGeoLoading } = useCampaignGeoRestriction(campaign);
  const { optedInAny, isLoading: isParticipationLoading } =
    useMoneyAccountSweepstakesParticipation(seriesStatus === 'active');
  const { ensureOptedIn } = useMoneyAccountSweepstakesOptIn();
  const { ensureBound, bindingConflict } = useMoneyAccountSweepstakesBinding();
  const hasActionableAddMoneyOptions = useHasActionableAddMoneyOptions();
  const opensSocialOnboarding = shouldOpenSocialTabBeforeCampaignOptIn({
    isSocialV1Enabled,
    socialProfileRequired: campaign.socialProfileRequired,
    hasSocialProfile,
  });
  const buttonLabel = optedInAny
    ? localizedText.addFundsTitle
    : opensSocialOnboarding
      ? strings('rewards.campaign.create_username')
      : localizedText.joinTheSweepstakesTitle;
  const optInSheetTitle = localizedText.joinTheSweepstakesTitle;

  const showBindingConflictToast = useCallback(() => {
    showToast(
      RewardsToastOptions.entriesClosed(
        localizedText.bindingConflictTitle,
        localizedText.bindingConflictDescription,
      ),
    );
  }, [
    showToast,
    RewardsToastOptions,
    localizedText.bindingConflictTitle,
    localizedText.bindingConflictDescription,
  ]);

  const showNoFundingOptionsToast = useCallback(() => {
    showToast(
      RewardsToastOptions.entriesClosed(
        localizedText.addFundsNoBalanceTitle,
        localizedText.addFundsNoBalanceDescription,
      ),
    );
  }, [
    showToast,
    RewardsToastOptions,
    localizedText.addFundsNoBalanceTitle,
    localizedText.addFundsNoBalanceDescription,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (!pendingNoFundingToastRef.current) {
        return;
      }
      pendingNoFundingToastRef.current = false;
      showNoFundingOptionsToast();
    }, [showNoFundingOptionsToast]),
  );

  const navigateToAddMoney = useCallback(() => {
    if (!hasActionableAddMoneyOptions) {
      pendingNoFundingToastRef.current = true;
    }
    navigation.navigate(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
      // Lands the funded user on Money home pushed over this campaign, so back
      // returns to Rewards instead of dropping them on the Money tab.
      params: { launchedFrom: ConfirmationLaunchSource.Rewards },
    });
  }, [hasActionableAddMoneyOptions, navigation]);

  const handleGeoLockedPress = useCallback(() => {
    showToast(
      RewardsToastOptions.entriesClosed(
        strings('rewards.campaign.geo_locked_toast_title'),
        strings('rewards.campaign.geo_locked_toast_description'),
      ),
    );
  }, [showToast, RewardsToastOptions]);

  const handleCustomOptIn = useCallback(async (): Promise<boolean> => {
    const result = await ensureOptedIn();
    if (result.reason === 'binding-conflict') {
      showBindingConflictToast();
      // Close the sheet so the toast is the only failure signal (avoids a
      // generic error banner on top of the conflict-specific toast).
      setIsOptInSheetOpen(false);
      return false;
    }
    const refusal = result.refusal;
    if (
      result.reason === 'refused' &&
      refusal &&
      hasCampaignOptInRefusalMessage(refusal.code)
    ) {
      // The sheet explains a refusal with its own message. An unknown or
      // missing code returns false instead, so the sheet keeps the generic
      // banner.
      throw new CampaignOptInError(refusal.status, refusal.code);
    }
    return result.success;
  }, [ensureOptedIn, showBindingConflictToast]);

  const handleOptInSheetClose = useCallback(() => {
    setIsOptInSheetOpen(false);
  }, []);

  const handlePress = useCallback(async () => {
    if (isGeoLoading) {
      return;
    }
    if (isGeoRestricted) {
      handleGeoLockedPress();
      return;
    }
    if (optedInAny) {
      if (bindingConflict) {
        showBindingConflictToast();
        return;
      }
      const bindingResult = await ensureBound();
      if (bindingResult === 'conflict') {
        showBindingConflictToast();
        return;
      }
      navigateToAddMoney();
      return;
    }
    if (
      shouldOpenSocialTabBeforeCampaignOptIn({
        isSocialV1Enabled,
        socialProfileRequired: campaign.socialProfileRequired,
        hasSocialProfile,
      })
    ) {
      openComposer();
      return;
    }
    setIsOptInSheetOpen(true);
  }, [
    isGeoLoading,
    isGeoRestricted,
    handleGeoLockedPress,
    optedInAny,
    bindingConflict,
    ensureBound,
    showBindingConflictToast,
    navigateToAddMoney,
    openComposer,
    isSocialV1Enabled,
    hasSocialProfile,
    campaign.socialProfileRequired,
  ]);

  if (seriesStatus !== 'active') {
    return null;
  }

  return (
    <>
      <Box className={inline ? 'pt-1' : 'mb-2 gap-2 px-4 pb-2 pt-4'}>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isGeoLoading || isParticipationLoading}
          loadingText={strings('rewards.campaign.geo_loading')}
          onPress={handlePress}
          testID={CAMPAIGN_CTA_TEST_IDS.CTA_BUTTON}
        >
          {buttonLabel}
        </Button>
      </Box>

      {isOptInSheetOpen && (
        <CampaignOptInSheet
          campaign={campaign}
          title={optInSheetTitle}
          legalTextVariant={TextVariant.BodyXs}
          legalBodyClassName="text-left text-alternative"
          onOptIn={handleCustomOptIn}
          onClose={handleOptInSheetClose}
        />
      )}
    </>
  );
};

export default MoneyAccountSweepstakesCampaignCTA;
