import { useCallback } from 'react';
import { useNavigation, NavigationProp } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Routes from '../../../../../constants/navigation/Routes';
import { selectPredictEnabledFlag } from '../../selectors/featureFlags';
import { usePredictEdgeBlocked } from '../../hooks/usePredictEdgeBlocked';
import type { PredictNavigationParamList } from '../../types/navigation';
import { PredictEventValues } from '../../constants/eventNames';
import type { PredictPosition } from '../../types';
import { HomeSectionNames } from '../../../../Views/Homepage/hooks/useHomeViewedEvent';
import { strings } from '../../../../../../locales/i18n';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';

export const usePredictNavigationHandlers = (): {
  handleViewAllPredictions: (
    transactionActiveAbTests?: TransactionActiveAbTestEntry[],
  ) => void;
  handleViewAllFromPositions: () => void;
  handlePositionPress: (position: PredictPosition) => void;
} => {
  const navigation =
    useNavigation<NavigationProp<PredictNavigationParamList>>();
  const handleViewAllPredictions = useCallback(
    (transactionActiveAbTests?: TransactionActiveAbTestEntry[]) => {
      const activeAbTests = Array.isArray(transactionActiveAbTests)
        ? transactionActiveAbTests
        : undefined;

      navigation.navigate(Routes.PREDICT.ROOT, {
        screen: Routes.PREDICT.MARKET_LIST,
        params: {
          entryPoint: PredictEventValues.ENTRY_POINT.HOME_SECTION,
          ...(activeAbTests?.length && {
            transactionActiveAbTests: activeAbTests,
          }),
        },
      });
    },
    [navigation],
  );

  const handleViewAllFromPositions = useCallback(() => {
    navigation.navigate(Routes.PREDICT.ROOT, {
      screen: Routes.PREDICT.MARKET_LIST,
      params: {
        entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_POSITIONS,
      },
    });
  }, [navigation]);

  const handlePositionPress = useCallback(
    (position: PredictPosition) => {
      navigation.navigate(Routes.PREDICT.ROOT, {
        screen: Routes.PREDICT.MARKET_DETAILS,
        params: {
          marketId: position.marketId,
          entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_POSITIONS,
        },
      });
    },
    [navigation],
  );

  return {
    handleViewAllPredictions,
    handleViewAllFromPositions,
    handlePositionPress,
  };
};

export const usePredictionsCommonSetup = () => {
  const isPredictFlagEnabled = useSelector(selectPredictEnabledFlag);
  // After an edge block the homepage section stops its Polymarket reads
  // (positions, markets, live prices): each would fail the same way.
  const isEdgeBlocked = usePredictEdgeBlocked();
  const isPredictEnabled = isPredictFlagEnabled && !isEdgeBlocked;
  const title = strings('homepage.sections.predictions');
  const analyticsName = HomeSectionNames.PREDICT;
  const {
    handleViewAllPredictions,
    handleViewAllFromPositions,
    handlePositionPress,
  } = usePredictNavigationHandlers();

  return {
    isPredictEnabled,
    title,
    analyticsName,
    handleViewAllPredictions,
    handleViewAllFromPositions,
    handlePositionPress,
  };
};

export const useRefreshPredictPositions = ({
  refetchPositions,
}: {
  refetchPositions: () => Promise<unknown>;
}) =>
  useCallback(async () => {
    await refetchPositions();
  }, [refetchPositions]);
