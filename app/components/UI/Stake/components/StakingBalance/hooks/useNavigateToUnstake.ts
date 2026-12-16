import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import Routes from '../../../../../../constants/navigation/Routes';
import Engine from '../../../../../../core/Engine';
import { RootState } from '../../../../../../reducers';
import { earnSelectors } from '../../../../../../selectors/earnController';
import { selectEvmChainId } from '../../../../../../selectors/networkController';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import useEarnToasts from '../../../../Earn/hooks/useEarnToasts';
import { TokenI } from '../../../../Tokens/types';
import { EVENT_LOCATIONS } from '../../../constants/events';
import useStakingChain from '../../../hooks/useStakingChain';
import { trace, TraceName } from '../../../../../../util/trace';
import Logger from '../../../../../../util/Logger';

interface UseNavigateToUnstakeParams {
  asset: TokenI;
  hasEthToUnstake: boolean;
  text?: string;
}

const useNavigateToUnstake = ({
  asset,
  hasEthToUnstake,
  text = 'Unstake',
}: UseNavigateToUnstakeParams) => {
  const { navigate } = useNavigation<AppNavigationProp>();
  const analytics = useAnalytics();
  const { showToast, EarnToastOptions } = useEarnToasts();
  const chainId = useSelector(selectEvmChainId);
  const { isStakingSupportedChain } = useStakingChain();
  const { MultichainNetworkController } = Engine.context;

  const { outputToken } = useSelector((state: RootState) =>
    earnSelectors.selectEarnTokenPair(state, asset),
  );

  const navigateToUnstake = async () => {
    if (!outputToken) {
      Logger.error(
        new Error('Pooled staking unstake output token unavailable'),
        {
          chainId: asset.chainId,
          hasEthToUnstake,
          isETH: asset.isETH,
          isStaked: asset.isStaked,
          ticker: asset.ticker,
        },
      );
      showToast(EarnToastOptions.earnWithdrawal.detailsUnavailable);
      return;
    }

    trace({ name: TraceName.EarnWithdrawScreen });
    if (!isStakingSupportedChain) {
      await MultichainNetworkController.setActiveNetwork('mainnet');
    }
    navigate('StakeScreens', {
      screen: Routes.STAKING.UNSTAKE,
      params: {
        token: outputToken,
      },
    });
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.STAKE_WITHDRAW_BUTTON_CLICKED)
        .addProperties({
          location: EVENT_LOCATIONS.TOKEN_DETAILS,
          text,
          token_symbol: 'ETH',
          chain_id: chainId,
        })
        .build(),
    );
  };

  return { navigateToUnstake };
};

export default useNavigateToUnstake;
