import { useCallback } from 'react';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Logger from '../../../../util/Logger';
import { strings } from '../../../../../locales/i18n';
import { PredictEventValues } from '../constants/eventNames';
import { usePredictActionGuard } from './usePredictActionGuard';
import { usePredictPreviewSheet } from '../contexts';
import type { PredictMarket, PredictPosition } from '../types';

interface UsePredictCashOutOptions {
  market: PredictMarket;
  callerName: string;
}

export const usePredictCashOut = ({
  market,
  callerName,
}: UsePredictCashOutOptions) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { executeGuardedAction } = usePredictActionGuard({ navigation });
  const { openSellSheet } = usePredictPreviewSheet();

  const onCashOut = useCallback(
    (position: PredictPosition) => {
      executeGuardedAction(
        () => {
          try {
            const outcome = market?.outcomes.find(
              (o) => o.id === position.outcomeId,
            );
            if (!outcome) {
              throw new Error(
                `Outcome not found for position ${position.id} (outcomeId: ${position.outcomeId})`,
              );
            }
            openSellSheet({
              market,
              position,
              outcome,
              entryPoint: PredictEventValues.ENTRY_POINT.PREDICT_MARKET_DETAILS,
            });
          } catch (error) {
            Logger.error(error as Error, {
              component: callerName,
              positionId: position.id,
              outcomeId: position.outcomeId,
            });
            toast({
              title: strings('predict.order.cashout_failed'),
              severity: ToastSeverity.Danger,
              hasNoTimeout: false,
              showCloseButton: false,
            });
          }
        },
        { attemptedAction: PredictEventValues.ATTEMPTED_ACTION.CASHOUT },
      );
    },
    [executeGuardedAction, market, openSellSheet, callerName],
  );

  return { onCashOut };
};
