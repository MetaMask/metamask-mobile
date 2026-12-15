import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  runAfterFocusedTransition,
  type FocusedTransitionNavigation,
} from '../utils/runAfterFocusedTransition';
import Engine from '../../../../core/Engine';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import { selectCampaignParticipantOptedIn } from '../../../../reducers/rewards/selectors';
import type { BaseCampaignParticipantOutcomeDto } from '../../../../core/Engine/controllers/rewards-controller/types';

export interface UseCampaignParticipantOutcomeResult<
  T extends BaseCampaignParticipantOutcomeDto,
> {
  outcome: T | null;
  isLoading: boolean;
  hasError: boolean;
}

export interface CampaignOutcomeFetchConfig {
  messengerAction: string;
}

export function useCampaignParticipantOutcome<
  T extends BaseCampaignParticipantOutcomeDto,
>(
  campaignId: string | undefined,
  config: CampaignOutcomeFetchConfig,
): UseCampaignParticipantOutcomeResult<T> {
  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const isOptedIn = useSelector(
    selectCampaignParticipantOptedIn(subscriptionId, campaignId),
  );
  const [outcome, setOutcome] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  const navigation = useNavigation<FocusedTransitionNavigation>();
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  const fetchOutcome = useCallback(
    async (isCancelled: () => boolean): Promise<void> => {
      if (!subscriptionId || !campaignId || !isOptedIn) {
        if (isCancelled()) {
          return;
        }
        setOutcome(null);
        setIsLoading(false);
        setHasError(false);
        return;
      }

      try {
        setIsLoading(true);
        setHasError(false);
        const result = await Engine.controllerMessenger.call(
          config.messengerAction as Parameters<
            typeof Engine.controllerMessenger.call
          >[0],
          campaignId,
          subscriptionId,
        );
        if (isCancelled()) {
          return;
        }
        setOutcome(result as T);
      } catch {
        if (isCancelled()) {
          return;
        }
        setOutcome(null);
        setHasError(true);
      } finally {
        if (!isCancelled()) {
          setIsLoading(false);
        }
      }
    },
    [campaignId, subscriptionId, isOptedIn, config.messengerAction],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const handle = runAfterFocusedTransition(navigationRef.current, () => {
        if (!active || !navigationRef.current.isFocused()) {
          return;
        }
        void fetchOutcome(() => !active);
      });
      return () => {
        active = false;
        handle.cancel();
      };
    }, [fetchOutcome]),
  );

  return { outcome, isLoading, hasError };
}

export default useCampaignParticipantOutcome;
