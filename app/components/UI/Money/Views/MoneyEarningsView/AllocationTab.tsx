import React, { useCallback, useRef } from 'react';
import { ScrollView } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  SectionDivider,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { useHistoricalVaultApys } from '../../hooks/useHistoricalVaultApys';
import useMountEffect from '../../hooks/useMountEffect';
import { useMoneyVaultComposition } from '../../hooks/useMoneyVaultComposition';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import AllocationDetails from './components/AllocationDetails';
import { buildAllocationDetailsModel } from './components/AllocationDetails/AllocationDetails.model';
import MoneyVaultCompositionChart from './components/MoneyVaultCompositionChart';
import MoneyVaultCompositionMarketsTable from './components/MoneyVaultCompositionMarketsTable';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import Logger from '../../../../../util/Logger';

export const setAllocationScrollEnabled = (
  scrollView: Pick<ScrollView, 'setNativeProps'> | null,
  enabled: boolean,
): void => {
  scrollView?.setNativeProps({ scrollEnabled: enabled });
};

interface AllocationTabProps {
  animationsEnabled: boolean;
  isScreenTransitionComplete?: boolean;
}

const AllocationTab = ({
  animationsEnabled,
  isScreenTransitionComplete = true,
}: AllocationTabProps): React.ReactElement => {
  const tw = useTailwind();
  const { trackComponentViewed, trackSurfaceClicked, trackButtonClicked } =
    useMoneyAnalytics({
      screen_name: SCREEN_NAMES.MONEY_EARNINGS,
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION,
    });
  useMountEffect(() => {
    trackComponentViewed();
  });

  const {
    data: vaultCompositionData,
    isLoading: isCompositionLoading,
    isError,
    refresh: refreshVaultComposition,
  } = useMoneyVaultComposition();
  const { data: historicalApyData, isLoading: isApyLoading } =
    useHistoricalVaultApys();
  const allocationDetailsModel = buildAllocationDetailsModel(
    vaultCompositionData,
    historicalApyData,
  );

  const scrollViewRef = useRef<ScrollView>(null);
  const hasTrackedChartInteraction = useRef(false);

  const setScrollEnabled = useCallback((enabled: boolean): void => {
    setAllocationScrollEnabled(scrollViewRef.current, enabled);
  }, []);

  const handleChartInteraction = useCallback((): void => {
    if (hasTrackedChartInteraction.current) {
      return;
    }
    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_VAULT_COMPOSITION_CHART,
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    hasTrackedChartInteraction.current = true;
  }, [trackSurfaceClicked]);

  const handleRetry = useCallback((): void => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.REFRESH_DATA,
      label_key: 'money.earnings.allocation_retry',
    });
    refreshVaultComposition().catch((error: unknown) => {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        '[AllocationTab] Failed to refetch vault composition',
      );
    });
  }, [refreshVaultComposition, trackButtonClicked]);

  const renderContent = (): React.ReactElement => {
    if (isError || (!vaultCompositionData && !isCompositionLoading)) {
      return (
        <Box
          testID={MoneyEarningsViewTestIds.ALLOCATION_ERROR}
          accessibilityRole="alert"
          className="w-full flex-1 items-center justify-center gap-3 px-4 py-8"
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('money.earnings.allocation_error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={handleRetry}
            className="justify-center self-center"
          >
            {strings('money.earnings.allocation_retry')}
          </Button>
        </Box>
      );
    }

    if (
      !isCompositionLoading &&
      vaultCompositionData?.components.length === 0
    ) {
      return (
        <Box
          testID={MoneyEarningsViewTestIds.ALLOCATION_EMPTY}
          className="items-center justify-center px-4 py-8"
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('money.earnings.allocation_empty')}
          </Text>
        </Box>
      );
    }

    return (
      <Box className="w-full gap-6">
        {vaultCompositionData?.data_freshness === 'degraded' ? (
          <Text
            testID={MoneyEarningsViewTestIds.ALLOCATION_DEGRADED}
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('money.earnings.allocation_degraded')}
          </Text>
        ) : null}
        <Box className="items-center">
          <MoneyVaultCompositionChart
            components={vaultCompositionData?.components ?? []}
            isLoading={isCompositionLoading}
            isScreenTransitionComplete={isScreenTransitionComplete}
            animationsEnabled={animationsEnabled}
            setScrollEnabled={setScrollEnabled}
            onInteraction={handleChartInteraction}
          />
        </Box>
        <Box className="w-full gap-2">
          <MoneyVaultCompositionMarketsTable
            components={vaultCompositionData?.components ?? []}
            isLoading={isCompositionLoading}
            animationsEnabled={animationsEnabled}
            marketLabel={strings('money.earnings.markets')}
            allocationLabel={strings('money.earnings.allocation')}
            apyLabel={strings('money.earnings.apy')}
            networkLabel={strings('money.earnings.monad')}
          />
        </Box>
        <SectionDivider
          testID={MoneyEarningsViewTestIds.ALLOCATION_DETAILS_DIVIDER}
          accessible={false}
          className="m-0 -mx-4"
        />
        <Box className="w-full">
          <AllocationDetails
            animationsEnabled={animationsEnabled}
            model={allocationDetailsModel}
            isApyLoading={isApyLoading}
            isCompositionLoading={isCompositionLoading}
          />
        </Box>
        <SectionDivider
          testID={MoneyEarningsViewTestIds.ALLOCATION_RISKS_DIVIDER}
          accessible={false}
          className="m-0 -mx-4"
        />
        <Box className="w-full gap-2">
          <Text
            variant={TextVariant.HeadingSm}
            color={TextColor.TextAlternative}
          >
            {strings('money.earnings.risks_and_disclosures.title')}
          </Text>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('money.earnings.risks_and_disclosures.description')}
          </Text>
        </Box>
      </Box>
    );
  };

  return (
    <ScrollView
      ref={scrollViewRef}
      style={tw.style('flex-1')}
      contentContainerStyle={tw.style('items-center px-4 py-2')}
      showsVerticalScrollIndicator={false}
    >
      {renderContent()}
    </ScrollView>
  );
};

export default AllocationTab;
