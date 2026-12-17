import React, { useCallback, useState } from 'react';
import {
  getFocusedRouteNameFromRoute,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Routes from '../../../../constants/navigation/Routes';
import { transparentModalStackOptions } from '../../../../constants/navigation/clearStackNavigatorOptions';
import { Confirm } from '../../../Views/confirmations/components/confirm';
import { PayWithBottomSheet } from '../../../Views/confirmations/components/modals/pay-with-bottom-sheet/pay-with-bottom-sheet';
import { PayWithModal } from '../../../Views/confirmations/components/modals/pay-with-modal/pay-with-modal';
import { useEmptyNavHeaderForConfirmations } from '../../../Views/confirmations/hooks/ui/useEmptyNavHeaderForConfirmations';
import {
  hasPredictVisitEntry,
  PredictVisitProvider,
  readPredictVisitEntry,
} from '../analytics';
import { usePredictAccountReadinessTracking } from '../analytics/usePredictAccountReadinessTracking';
import { useReportResolvedVenueChange } from '../analytics/useVenueEvents';
import { useNextVenueId } from '../implementation';
import type { PredictConfiguredVenue } from '../implementation/types';
import { PredictDeviceAuthBootstrap } from '../auth/PredictDeviceAuthBootstrap';
import KalshiOnboarding from '../../KYC/Kalshi/KalshiOnboarding';
import { PredictHome } from '../views/PredictHome/PredictHome';
import { PredictOrderFlowProvider } from '../views/PredictOrderFlow';
import { PredictWithdrawScreen } from '../views/PredictWithdrawFlow';
import { PredictEventScreen } from '../views/PredictEvent/PredictEventScreen';
import { PredictFeedScreen } from '../views/PredictFeedScreen/PredictFeedScreen';
import { PredictPortfolioScreen } from '../views/PredictPortfolio/PredictPortfolioScreen';
import { PredictSearchScreen } from '../views/PredictSearch/PredictSearchScreen';
import {
  PredictDepositScreen,
  useCancelDepositOnPredictExit,
} from '../views/PredictDeposit';
import PredictKalshiStepUp from '../views/PredictKalshiStepUp/PredictKalshiStepUpScreen';
import type { PredictAppRouteParamList } from './appRoutes';
import type { PredictNextStackParamList } from './types';
import { PredictNextRoutes } from './routes';

const Stack = createNativeStackNavigator<PredictNextStackParamList>();

/** Reports readiness changes for the visit. Renders nothing. */
const PredictAccountReadinessTracker = () => {
  usePredictAccountReadinessTracking(
    useNextVenueId() as string as PredictConfiguredVenue,
  );
  return null;
};

const NEXT_ROUTE_NAMES: readonly string[] = Object.values(PredictNextRoutes);

/** Reports, inside the visit, a Venue the app picked on its own. */
const ResolvedVenueChangeReporter = () => {
  useReportResolvedVenueChange('next');
  return null;
};

/**
 * The PredictNext stack. The visit entry comes from the `Predict` route it
 * was opened with, so every screen and sheet below shares it. Navigating to
 * the route without an entry, as Add funds does from the Order sheet,
 * replaces its params but keeps the visit's entry.
 */
const PredictNextStack = () => {
  useCancelDepositOnPredictExit();
  const navigation = useNavigation();
  const { key, params } =
    useRoute<RouteProp<PredictAppRouteParamList, 'Predict'>>();
  const [entry, setEntry] = useState(() => readPredictVisitEntry(params));
  const [enteredWith, setEnteredWith] = useState(params);
  if (params !== enteredWith) {
    setEnteredWith(params);
    if (hasPredictVisitEntry(params)) {
      setEntry(readPredictVisitEntry(params));
    }
  }
  const getFocusedRouteName = useCallback(() => {
    const predictRoute = navigation
      .getState()
      ?.routes.find((route) => route.key === key);
    const routeName = predictRoute
      ? getFocusedRouteNameFromRoute(predictRoute)
      : undefined;
    // A screen this stack does not have opens its initial route.
    return routeName !== undefined && NEXT_ROUTE_NAMES.includes(routeName)
      ? routeName
      : PredictNextRoutes.HOME;
  }, [key, navigation]);
  const emptyNavHeaderOptions = useEmptyNavHeaderForConfirmations();

  return (
    <PredictVisitProvider
      entry={entry}
      getFocusedRouteName={getFocusedRouteName}
    >
      <PredictAccountReadinessTracker />
      <ResolvedVenueChangeReporter />
      <PredictDeviceAuthBootstrap>
        {/* Kalshi onboarding runs through VendorOnboardingController (KalshiOnboarding) and replaces the demo sheet. */}
        <PredictOrderFlowProvider>
          <Stack.Navigator
            initialRouteName={PredictNextRoutes.HOME}
            screenOptions={{ headerShown: false }}
          >
            <Stack.Screen
              name={PredictNextRoutes.HOME}
              component={PredictHome}
              options={{ animation: 'none' }}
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
              name={PredictNextRoutes.KALSHI_ONBOARDING}
              component={KalshiOnboarding}
            />
            <Stack.Screen
              name={PredictNextRoutes.KALSHI_STEP_UP}
              component={PredictKalshiStepUp}
            />
            {/* The MetaMask Pay deposit: Add funds opens the shared custom
                amount confirmation, and its Pay with pickers, on this stack. */}
            <Stack.Screen
              name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
              component={Confirm}
              options={emptyNavHeaderOptions}
            />
            <Stack.Screen
              name={Routes.CONFIRMATION_PAY_WITH_MODAL}
              component={PayWithModal}
              options={transparentModalStackOptions}
            />
            <Stack.Screen
              name={Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET}
              component={PayWithBottomSheet}
              options={transparentModalStackOptions}
            />
          </Stack.Navigator>
        </PredictOrderFlowProvider>
      </PredictDeviceAuthBootstrap>
    </PredictVisitProvider>
  );
};

export default PredictNextStack;
