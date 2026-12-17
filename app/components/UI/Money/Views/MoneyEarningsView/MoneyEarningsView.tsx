import React, { useCallback, useMemo, useState } from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { Box, IconSize, Spinner } from '@metamask/design-system-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../../../../../../locales/i18n';
import { useScreenTransitionComplete } from '../../../../hooks/useScreenTransitionComplete';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import useMoneyVaultState from '../../hooks/useMoneyVaultState';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import TabsBar from '../../../../../component-library/components-temp/Tabs/TabsBar';
import type { TabItem } from '../../../../../component-library/components-temp/Tabs/TabsBar/TabsBar.types';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectMoneyBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/moneyBrandRefresh';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import type {
  MoneyEarningsTab,
  MoneyNavigationParamList,
} from '../../types/navigation';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import EarningsTab from './EarningsTab';
import ApyTab from './ApyTab';
import AllocationTab from './AllocationTab';
import MoneyEarningsFooter from './MoneyEarningsFooter';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { COMPONENT_NAMES, SCREEN_NAMES } from '../../constants/moneyEvents';
import useMountEffect from '../../hooks/useMountEffect';
import { selectMoneyEarningsTabVisibilityConfig } from '../../selectors/featureFlags';
import { MoneyVaultKind } from '../../utils/moneyVaultState';

type MoneyEarningsRoute = RouteProp<MoneyNavigationParamList, 'MoneyEarnings'>;

type MoneyEarningsTabItem = TabItem & { key: MoneyEarningsTab };

const getInitialActiveTab = (
  requestedTab: MoneyEarningsTab | undefined,
): MoneyEarningsTab =>
  requestedTab === 'allocation' ||
  requestedTab === 'apy' ||
  requestedTab === 'earnings'
    ? requestedTab
    : 'earnings';

const isEnabledTab = (
  tab: MoneyEarningsTab,
): tab is Extract<MoneyEarningsTab, 'earnings' | 'apy' | 'allocation'> =>
  tab === 'earnings' || tab === 'apy' || tab === 'allocation';

const MoneyEarningsView = (): React.ReactElement => {
  const navigation = useNavigation<AppNavigationProp>();
  const { bottom } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectMoneyBrandRefreshEnabled);
  const tabVisibilityConfig = useSelector(
    selectMoneyEarningsTabVisibilityConfig,
  );
  const { params } = useRoute<MoneyEarningsRoute>();
  const initialActiveTab = getInitialActiveTab(params?.activeTab);
  const isScreenTransitionComplete = useScreenTransitionComplete();
  const [hardwareTier] = useState(() => getHardwareTier());
  const reduceMotion = useReduceMotion();
  const animationsEnabled = hardwareTier !== 'LOW' && !reduceMotion;
  const { currentVault, positionsQuery } = useMoneyVaultState(false);
  const [selectedTab, setSelectedTab] =
    useState<MoneyEarningsTab>(initialActiveTab);

  const { trackScreenViewed, trackSurfaceClicked } = useMoneyAnalytics({
    screen_name: SCREEN_NAMES.MONEY_EARNINGS,
  });

  useMountEffect(trackScreenViewed);

  const allTabs = useMemo<MoneyEarningsTabItem[]>(
    () => [
      {
        key: 'earnings',
        label: strings('money.earnings.tab_earnings'),
        content: null,
        testID: MoneyEarningsViewTestIds.TAB_EARNINGS,
      },
      {
        key: 'apy',
        label: strings('money.earnings.tab_apy'),
        content: null,
        testID: MoneyEarningsViewTestIds.TAB_APY,
      },
      {
        key: 'allocation',
        label: strings('money.earnings.tab_allocation'),
        content: null,
        testID: MoneyEarningsViewTestIds.TAB_ALLOCATION,
      },
    ],
    [],
  );
  const visibility =
    tabVisibilityConfig[
      currentVault === MoneyVaultKind.Premium ? 'premium' : 'standard'
    ];

  const enabledTabs = useMemo(
    () => allTabs.filter(({ key }) => visibility[key]),
    [allTabs, visibility],
  );

  const activeTab = enabledTabs.some(({ key }) => key === selectedTab)
    ? selectedTab
    : enabledTabs[0].key;

  const handleTabPress = useCallback(
    (index: number): void => {
      const newTab = enabledTabs[index];
      if (
        !newTab ||
        newTab.isDisabled ||
        !isEnabledTab(newTab.key) ||
        activeTab === newTab.key
      ) {
        return;
      }
      setSelectedTab(newTab.key);

      const componentName =
        newTab.key === 'apy'
          ? COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY
          : newTab.key === 'allocation'
            ? COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_ALLOCATION
            : COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_EARNINGS;

      trackSurfaceClicked({
        component_name: componentName,
        redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
      });
    },
    [activeTab, enabledTabs, trackSurfaceClicked],
  );
  const activeTabIndex = enabledTabs.findIndex(({ key }) => key === activeTab);

  return (
    <Box
      testID={MoneyEarningsViewTestIds.CONTAINER}
      className="flex-1 bg-default"
      style={{ paddingBottom: bottom }}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={strings('money.earnings.title')}
        onBack={navigation.goBack}
        backButtonProps={{ testID: MoneyEarningsViewTestIds.BACK_BUTTON }}
      />
      {positionsQuery.isLoading ? (
        <Box
          testID={MoneyEarningsViewTestIds.VAULT_LOADING}
          className="flex-1 items-center justify-center"
        >
          <Spinner
            testID={MoneyEarningsViewTestIds.VAULT_LOADING_SPINNER}
            spinnerIconProps={{ size: IconSize.Lg }}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={strings('money.earnings.loading_earnings')}
          />
        </Box>
      ) : (
        <>
          <Box className="py-4">
            <TabsBar
              tabs={enabledTabs}
              activeIndex={activeTabIndex}
              onTabPress={handleTabPress}
            />
          </Box>
          {activeTab === 'earnings' ? (
            <Box
              testID={MoneyEarningsViewTestIds.EARNINGS_PANEL}
              className="flex-1"
            >
              <EarningsTab
                animationsEnabled={animationsEnabled}
                isScreenTransitionComplete={isScreenTransitionComplete}
              />
            </Box>
          ) : null}
          {activeTab === 'apy' ? (
            <Box testID={MoneyEarningsViewTestIds.APY_PANEL} className="flex-1">
              <ApyTab
                animationsEnabled={animationsEnabled}
                isScreenTransitionComplete={isScreenTransitionComplete}
              />
            </Box>
          ) : null}
          {activeTab === 'allocation' ? (
            <Box
              testID={MoneyEarningsViewTestIds.ALLOCATION_PANEL}
              className="flex-1"
            >
              <AllocationTab
                animationsEnabled={animationsEnabled}
                isScreenTransitionComplete={isScreenTransitionComplete}
              />
            </Box>
          ) : null}
          <MoneyEarningsFooter />
        </>
      )}
    </Box>
  );
};

export default MoneyEarningsView;
