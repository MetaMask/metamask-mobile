import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useCallback } from 'react';
import { ConfirmationLoader } from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import { usePredictTrading } from './usePredictTrading';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { selectPredictWithdrawTransaction } from '../selectors/predictController';
import Routes from '../../../../constants/navigation/Routes';

export const usePredictWithdraw = () => {
  const { prepareWithdraw } = usePredictTrading();
  const { navigateToConfirmation } = useConfirmNavigation();
  const navigation = useNavigation<AppNavigationProp>();

  const withdrawTransaction = useSelector(selectPredictWithdrawTransaction);

  const withdraw = useCallback(async () => {
    try {
      navigateToConfirmation({
        loader: ConfirmationLoader.CustomAmount,
        stack: Routes.PREDICT.ROOT,
      });

      const response = await prepareWithdraw({});

      return response;
    } catch (err) {
      navigation.goBack();
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to prepare withdraw';

      // Show error toast to user
      toast({
        title: strings('predict.withdraw.error_title'),
        description: errorMessage,
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });

      console.error('Failed to proceed with withdraw:', err);
    }
  }, [navigateToConfirmation, navigation, prepareWithdraw]);

  return { withdraw, withdrawTransaction };
};
