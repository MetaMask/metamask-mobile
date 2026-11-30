import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Routes from '../../../../constants/navigation/Routes';
import {
  clearNativeStackNavigatorOptions,
  transparentModalScreenOptions,
} from '../../../../constants/navigation/clearStackNavigatorOptions';
import { Confirm } from '../../../Views/confirmations/components/confirm';
import { PayWithBottomSheet } from '../../../Views/confirmations/components/modals/pay-with-bottom-sheet/pay-with-bottom-sheet';
import { PayWithModal } from '../../../Views/confirmations/components/modals/pay-with-modal/pay-with-modal';
import { useEmptyNavHeaderForConfirmations } from '../../../Views/confirmations/hooks/ui/useEmptyNavHeaderForConfirmations';
import { PredictDeviceAuthBootstrap } from '../auth/PredictDeviceAuthBootstrap';
import { KalshiDemoOnboardingGate } from '../onboarding/KalshiDemoOnboardingGate';
import { PredictHome } from '../views/PredictHome/PredictHome';
import { PredictOrderFlowProvider } from '../views/PredictOrderFlow';
import { PredictWithdrawScreen } from '../views/PredictWithdrawFlow';
import { PredictEventScreen } from '../views/PredictEvent/PredictEventScreen';
import { PredictFeedScreen } from '../views/PredictFeedScreen/PredictFeedScreen';
import { PredictPortfolioScreen } from '../views/PredictPortfolio/PredictPortfolioScreen';
import { PredictSearchScreen } from '../views/PredictSearch/PredictSearchScreen';
import { PredictDepositScreen } from '../views/PredictDeposit/PredictDepositScreen';
import type { PredictNextStackParamList } from './types';
import { PredictNextRoutes } from './routes';

const Stack = createNativeStackNavigator<PredictNextStackParamList>();

const PredictNextStack = () => {
  const emptyNavHeaderOptions = useEmptyNavHeaderForConfirmations();

  return (
    <PredictDeviceAuthBootstrap>
      <KalshiDemoOnboardingGate>
        <PredictOrderFlowProvider>
          <Stack.Navigator
            initialRouteName={PredictNextRoutes.HOME}
            screenOptions={{ headerShown: false }}
          >
            <Stack.Screen
              name={PredictNextRoutes.HOME}
              component={PredictHome}
            />
            <Stack.Screen
              name={PredictNextRoutes.FEED}
              component={PredictFeedScreen}
            />
            <Stack.Screen
              name={PredictNextRoutes.EVENT}
              component={PredictEventScreen}
            />
            <Stack.Screen
              name={PredictNextRoutes.PORTFOLIO}
              component={PredictPortfolioScreen}
            />
            <Stack.Screen
              name={PredictNextRoutes.SEARCH}
              component={PredictSearchScreen}
            />
            <Stack.Screen
              name={PredictNextRoutes.DEPOSIT}
              component={PredictDepositScreen}
            />
            <Stack.Screen
              name={PredictNextRoutes.WITHDRAW}
              component={PredictWithdrawScreen}
            />
            <Stack.Screen
              name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
              component={Confirm}
              options={emptyNavHeaderOptions}
            />
            <Stack.Screen
              name={Routes.CONFIRMATION_PAY_WITH_MODAL}
              component={PayWithModal}
              options={{
                ...clearNativeStackNavigatorOptions,
                ...transparentModalScreenOptions,
              }}
            />
            <Stack.Screen
              name={Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET}
              component={PayWithBottomSheet}
              options={{
                ...clearNativeStackNavigatorOptions,
                ...transparentModalScreenOptions,
              }}
            />
          </Stack.Navigator>
        </PredictOrderFlowProvider>
      </KalshiDemoOnboardingGate>
    </PredictDeviceAuthBootstrap>
  );
};

export default PredictNextStack;
