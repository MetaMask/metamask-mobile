import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectHasAcceptedVipInvite,
  selectHasAcceptedVipRefereeInvite,
  selectIsVipReferee,
} from '../../../../reducers/rewards/selectors';
import { selectIsCurrentSubscriptionVipEnabled } from '../../../../selectors/rewards';
import { selectVipProgramEnabled } from '../../../../selectors/featureFlagController/vipProgram';
import { navigateToRewardsRoute } from '../utils';
import { useVipTitleUnlock } from './useVipTitleUnlock';

export interface RewardsVipHeaderState {
  showVip: boolean;
  showVipReferee: boolean;
  onVipPress: () => void;
  onVipRefereePress: () => void;
  onTitlePress: () => void;
}

/**
 * Shared VIP header state and navigation for both Rewards dashboards: which
 * VIP icons show, where each one routes (splash vs view), and the multi-tap
 * title unlock.
 */
export function useRewardsVipHeader(
  subscriptionId: string | null | undefined,
): RewardsVipHeaderState {
  const navigation = useNavigation<AppNavigationProp>();
  const isVipProgramEnabled = useSelector(selectVipProgramEnabled);
  const isVipEnabled = useSelector(selectIsCurrentSubscriptionVipEnabled);
  const isVipReferee = useSelector(selectIsVipReferee);
  const hasAcceptedVipInvite = useSelector(
    selectHasAcceptedVipInvite(subscriptionId),
  );
  const hasAcceptedVipRefereeInvite = useSelector(
    selectHasAcceptedVipRefereeInvite(subscriptionId),
  );

  const onTitlePress = useVipTitleUnlock({ subscriptionId, isVipEnabled });

  const onVipPress = useCallback(() => {
    navigateToRewardsRoute(
      navigation,
      hasAcceptedVipInvite
        ? Routes.REWARDS_VIP_VIEW
        : Routes.REWARDS_VIP_SPLASH_VIEW,
    );
  }, [hasAcceptedVipInvite, navigation]);

  const onVipRefereePress = useCallback(() => {
    navigateToRewardsRoute(
      navigation,
      hasAcceptedVipRefereeInvite
        ? Routes.REWARDS_VIP_REFEREE_VIEW
        : Routes.REWARDS_VIP_REFEREE_SPLASH_VIEW,
    );
  }, [hasAcceptedVipRefereeInvite, navigation]);

  return {
    showVip: isVipProgramEnabled && isVipEnabled,
    showVipReferee: isVipProgramEnabled && isVipReferee,
    onVipPress,
    onVipRefereePress,
    onTitlePress,
  };
}
