import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { PredictDeviceAuthBootstrap } from '../auth/PredictDeviceAuthBootstrap';
import KalshiOnboarding from '../../KYC/Kalshi/KalshiOnboarding';
import { PredictHome } from '../views/PredictHome/PredictHome';
import { PredictOrderFlowProvider } from '../views/PredictOrderFlow';
import { PredictWithdrawScreen } from '../views/PredictWithdrawFlow';
import { PredictEventScreen } from '../views/PredictEvent/PredictEventScreen';
import { PredictFeedScreen } from '../views/PredictFeedScreen/PredictFeedScreen';
import { PredictPortfolioScreen } from '../views/PredictPortfolio/PredictPortfolioScreen';
import { PredictSearchScreen } from '../views/PredictSearch/PredictSearchScreen';
import { PredictDepositScreen } from '../views/PredictDeposit/PredictDepositScreen';
import PredictKalshiStepUp from '../views/PredictKalshiStepUp/PredictKalshiStepUpScreen';
import type { PredictNextStackParamList } from './types';
import { PredictNextRoutes } from './routes';

const Stack = createNativeStackNavigator<PredictNextStackParamList>();

const PredictNextStack = () => (
  <PredictDeviceAuthBootstrap>
    {/* Kalshi onboarding runs through VendorOnboardingController (KalshiOnboarding) and replaces the demo sheet. */}
    <PredictOrderFlowProvider>
      <Stack.Navigator
        initialRouteName={PredictNextRoutes.HOME}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name={PredictNextRoutes.HOME} component={PredictHome} />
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
          name={PredictNextRoutes.KALSHI_ONBOARDING}
          component={KalshiOnboarding}
        />
        <Stack.Screen
          name={PredictNextRoutes.KALSHI_STEP_UP}
          component={PredictKalshiStepUp}
        />
      </Stack.Navigator>
    </PredictOrderFlowProvider>
  </PredictDeviceAuthBootstrap>
);

export default PredictNextStack;
