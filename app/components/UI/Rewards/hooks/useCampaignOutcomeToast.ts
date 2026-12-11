import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  runAfterFocusedTransition,
  type FocusedTransitionNavigation,
} from '../utils/runAfterFocusedTransition';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type {
  BaseCampaignParticipantOutcomeDto,
  CampaignType,
  CampaignDto,
} from '../../../../core/Engine/controllers/rewards-controller/types';
import { getCampaignStatus } from '../components/Campaigns/CampaignTile.utils';
import { dismissCampaignOutcomeToast } from '../../../../reducers/rewards';
import {
  selectCampaigns,
  selectDismissedCampaignOutcomeToasts,
} from '../../../../reducers/rewards/selectors';
import { buildCampaignOutcomeToastCompositeKey } from '../../../../reducers/rewards/compositeKeys';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import { navigateToRewardsRoute } from '../utils';
import useRewardsToast from './useRewardsToast';
import type { RewardsStackParamList } from '../types/navigation';

const dismissToast = () => {
  try {
    toast.dismiss();
  } catch {
    // Toaster is registered at app root; ignore if it is not mounted yet.
  }
};

export interface CampaignOutcomeToastConfig {
  campaignType: CampaignType;
  useOutcome: (id: string | undefined) => {
    outcome: BaseCampaignParticipantOutcomeDto | null;
  };
  getWinnerNavigation: (campaign: CampaignDto) => {
    route: string;
    params: object;
  };
  getNonWinnerNavigation: (campaign: CampaignDto) => {
    route: string;
    params: object;
  };
}

export function useCampaignOutcomeToast(
  config: CampaignOutcomeToastConfig,
): void {
  const { campaignType, useOutcome } = config;
  const configRef = useRef(config);
  configRef.current = config;

  const dispatch = useDispatch();
  const { showToast, RewardsToastOptions } = useRewardsToast();
  const navigation = useNavigation<AppNavigationProp>();
  const transitionNavigation = useNavigation<FocusedTransitionNavigation>();
  const navigationRef = useRef(transitionNavigation);
  navigationRef.current = transitionNavigation;
  const [settledFocusVisit, setSettledFocusVisit] = useState<symbol | null>(
    null,
  );

  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const campaigns = useSelector(selectCampaigns);
  const dismissed = useSelector(selectDismissedCampaignOutcomeToasts);

  const targetCampaign = useMemo(() => {
    const completed = (campaigns ?? [])
      .filter(
        (c) => c.type === campaignType && getCampaignStatus(c) === 'complete',
      )
      .sort(
        (a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime(),
      );
    return completed[0] ?? null;
  }, [campaigns, campaignType]);

  const { outcome } = useOutcome(targetCampaign?.id);

  // Standardized variant derivation: winner = has code and not yet finalized
  const variant = useMemo((): 'winner' | 'non_winner' | null => {
    if (!outcome) return null;
    if (
      outcome.winnerVerificationCode &&
      outcome.outcomeStatus !== 'finalized'
    ) {
      return 'winner';
    }
    if (
      outcome.outcomeStatus === 'finalized' &&
      !outcome.winnerVerificationCode
    ) {
      return 'non_winner';
    }
    return null;
  }, [outcome]);

  const isDismissed = useMemo(() => {
    if (!variant || !targetCampaign || !subscriptionId) return true;
    const key = buildCampaignOutcomeToastCompositeKey(
      targetCampaign.id,
      subscriptionId,
      variant,
    );
    return dismissed[key] === true;
  }, [variant, targetCampaign, subscriptionId, dismissed]);

  const handleDismiss = useCallback(() => {
    if (!variant || !targetCampaign || !subscriptionId) return;
    dispatch(
      dismissCampaignOutcomeToast({
        campaignId: targetCampaign.id,
        subscriptionId,
        variant,
      }),
    );
    dismissToast();
  }, [variant, targetCampaign, subscriptionId, dispatch]);

  const handleCta = useCallback(() => {
    if (!targetCampaign || !variant) return;
    handleDismiss();
    const nav =
      variant === 'winner'
        ? configRef.current.getWinnerNavigation(targetCampaign)
        : configRef.current.getNonWinnerNavigation(targetCampaign);
    navigateToRewardsRoute(
      navigation,
      nav.route as keyof RewardsStackParamList,
      nav.params as never,
    );
  }, [variant, targetCampaign, handleDismiss, navigation]);

  // The outcome fetch can finish after the opening transition. Track the
  // transition from focus entry so later data can use the same settled visit.
  useFocusEffect(
    useCallback(() => {
      const handle = runAfterFocusedTransition(navigationRef.current, () => {
        setSettledFocusVisit(Symbol());
      });

      return () => {
        handle.cancel();
        setSettledFocusVisit(null);
      };
    }, []),
  );

  useEffect(() => {
    if (
      !settledFocusVisit ||
      !navigationRef.current.isFocused() ||
      !variant ||
      isDismissed ||
      !targetCampaign
    ) {
      return undefined;
    }

    if (variant === 'winner') {
      showToast(
        RewardsToastOptions.outcomeWinner({
          title: strings('rewards.campaign_outcome_toast.winner.title'),
          description: strings(
            'rewards.campaign_outcome_toast.winner.description',
            { campaignName: targetCampaign.name ?? '' },
          ),
          ctaLabel: strings('rewards.campaign_outcome_toast.winner.cta'),
          onCtaPress: handleCta,
          onClosePress: handleDismiss,
        }),
      );
    } else {
      showToast(
        RewardsToastOptions.outcomeNonWinner({
          title: strings('rewards.campaign_outcome_toast.non_winner.title'),
          description: strings(
            'rewards.campaign_outcome_toast.non_winner.description',
            { campaignName: targetCampaign.name ?? '' },
          ),
          ctaLabel: strings('rewards.campaign_outcome_toast.non_winner.cta'),
          onCtaPress: handleCta,
          onClosePress: handleDismiss,
        }),
      );
    }

    return dismissToast;
  }, [
    settledFocusVisit,
    variant,
    isDismissed,
    targetCampaign,
    showToast,
    RewardsToastOptions,
    handleCta,
    handleDismiss,
  ]);
}

export default useCampaignOutcomeToast;
