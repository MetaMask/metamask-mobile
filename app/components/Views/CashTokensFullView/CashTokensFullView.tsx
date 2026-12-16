import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  ButtonIconSize,
  FontWeight,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import Tokens from '../../UI/Tokens';
import { useMusdBalance } from '../../UI/Earn/hooks/useMusdBalance';
import {
  MUSD_CONVERSION_DEFAULT_CHAIN_ID,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN,
} from '../../UI/Earn/constants/musd';
import { useRampNavigation } from '../../UI/Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../UI/Ramp/constants/rampsBuyCufTags';
import {
  useSwapBridgeNavigation,
  SwapBridgeNavigationLocation,
} from '../../UI/Bridge/hooks/useSwapBridgeNavigation';
import MoneyMusdEmptyBalanceRow from '../../UI/Money/components/MoneyMusdEmptyBalanceRow';
import { MUSD_MAINNET_ASSET_FOR_DETAILS } from './CashTokensFullView.constants';
import CashTokensFullViewSkeleton from './CashTokensFullViewSkeleton';
import { useCashTokensRefresh } from './useCashTokensRefresh';
import { selectMoneyHubEnabledFlag } from '../../UI/Money/selectors/featureFlags';
import { useSelector } from 'react-redux';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { MONEY_HUB_EVENTS_CONSTANTS } from '../../UI/Money/constants/moneyHubEvents';
import { CashTokensFullViewTestIds } from './CashTokensFullView.testIds';
import HeaderBaseGlass from '../../../component-library/components-temp/HeaderBaseGlass';
import { PullToRefreshScrollView } from '../../../component-library/components-temp/PullToRefresh';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import { useScreenTransitionComplete } from '../../hooks/useScreenTransitionComplete';

const { EVENT_LOCATIONS: MONEY_EVENT_LOCATIONS } = MONEY_HUB_EVENTS_CONSTANTS;

const CashTokensFullView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { hasMusdBalanceOnAnyChain, tokenBalanceByChain } = useMusdBalance();

  const numChainsWithMusdBalance = Object.keys(tokenBalanceByChain).length;

  const handleEmptyMusdRowPress = useCallback(() => {
    navigation.navigate('Asset', {
      ...MUSD_MAINNET_ASSET_FOR_DETAILS,
    });
  }, [navigation]);

  const isMoneyHubEnabled = useSelector(selectMoneyHubEnabledFlag);

  // The token list and the screen-viewed event wait until the push settles.
  // The empty mUSD row stays on the first paint, with the existing skeleton
  // covering the funded list until then.
  const isTransitionComplete = useScreenTransitionComplete();

  const screenViewedRef = useRef(false);

  useEffect(() => {
    if (
      !isTransitionComplete ||
      screenViewedRef.current ||
      !isMoneyHubEnabled
    ) {
      return;
    }
    screenViewedRef.current = true;

    trackEvent(
      createEventBuilder(MetaMetricsEvents.MONEY_HUB_SCREEN_VIEWED).build(),
    );
  }, [createEventBuilder, isMoneyHubEnabled, isTransitionComplete, trackEvent]);

  const { refreshing, onRefresh } = useCashTokensRefresh();

  const { goToBuy } = useRampNavigation();
  const { goToSwaps } = useSwapBridgeNavigation({
    location: SwapBridgeNavigationLocation.MainView,
    sourcePage: 'CashTokensFullView',
  });

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSwapsPress = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.MONEY_HUB_SWAP_BUTTON_CLICKED)
        .addProperties({
          location: MONEY_EVENT_LOCATIONS.MONEY_HUB,
        })
        .build(),
    );

    goToSwaps();
  }, [createEventBuilder, goToSwaps, trackEvent]);

  const handleBuyPress = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.MONEY_HUB_BUY_BUTTON_CLICKED)
        .addProperties({
          location: MONEY_EVENT_LOCATIONS.MONEY_HUB,
        })
        .build(),
    );

    void goToBuy(
      {
        assetId: MUSD_TOKEN_ASSET_ID_BY_CHAIN[MUSD_CONVERSION_DEFAULT_CHAIN_ID],
      },
      { surface: RAMPS_BUY_CUF_SURFACE.CASH },
    );
  }, [createEventBuilder, goToBuy, trackEvent]);

  const balanceHeading = useMemo(
    () => (
      <Box className="px-4 pb-3 pt-2">
        <Text
          variant={TextVariant.HeadingLg}
          fontWeight={FontWeight.Bold}
          testID={CashTokensFullViewTestIds.HEADING}
        >
          {strings('money.your_balance')}
        </Text>
      </Box>
    ),
    [],
  );

  return (
    <SafeAreaView style={tw`flex-1 bg-default pb-4`}>
      <HeaderBaseGlass
        isGlass={isGlassHeader}
        isFloating={false}
        startButtonIconProps={{
          size: ButtonIconSize.Md,
          onPress: handleBackPress,
          iconName: IconName.ArrowLeft,
          testID: CashTokensFullViewTestIds.BACK_BUTTON,
        }}
        style={tw`p-4`}
        className="h-auto"
      >
        {strings('money.title')}
      </HeaderBaseGlass>
      {hasMusdBalanceOnAnyChain ? (
        isTransitionComplete ? (
          <Tokens
            isFullView
            showOnlyMusd
            hideLoadingSkeleton
            hasMusdBalanceOnAnyChain={hasMusdBalanceOnAnyChain}
            // MUSD-729: hide the "3% bonus" / price-rail secondary row on
            // mUSD entries inside Money Hub so the row reads as a balance
            // entry under the new "Your balance" heading.
            hideSecondaryPriceRow={isMoneyHubEnabled}
            listHeaderComponent={isMoneyHubEnabled ? balanceHeading : undefined}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : (
          <CashTokensFullViewSkeleton
            numChainsWithMusdBalance={numChainsWithMusdBalance}
            listHeaderComponent={isMoneyHubEnabled ? balanceHeading : undefined}
          />
        )
      ) : (
        <PullToRefreshScrollView
          refreshing={refreshing}
          onRefresh={onRefresh}
          scrollViewProps={{
            style: tw`flex-1`,
            showsVerticalScrollIndicator: false,
          }}
        >
          {isMoneyHubEnabled && balanceHeading}
          {/*
            MUSD-729 empty state: mirror the "Your balance" funded layout
            (mUSD avatar + network badge + $0.00 / 0 mUSD). The standard
            <Tokens /> list does not render a row for tokens with zero
            balance, and there is no shared design-system component that
            matches this presentation, so we fall back to a small bespoke
            row to keep the empty/funded structures visually consistent.
          */}
          <MoneyMusdEmptyBalanceRow onPress={handleEmptyMusdRowPress} />
        </PullToRefreshScrollView>
      )}
      {isMoneyHubEnabled && (
        <Box flexDirection={BoxFlexDirection.Row} className="gap-2 px-4 pt-4">
          <Box className="flex-1">
            <Button
              testID={CashTokensFullViewTestIds.SWAP_BUTTON}
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleSwapsPress}
            >
              {strings('money.convert_stablecoins.swap')}
            </Button>
          </Box>
          <Box className="flex-1">
            <Button
              testID={CashTokensFullViewTestIds.BUY_BUTTON}
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleBuyPress}
            >
              {strings('money.convert_stablecoins.buy')}
            </Button>
          </Box>
        </Box>
      )}
    </SafeAreaView>
  );
};

CashTokensFullView.displayName = 'CashTokensFullView';

export default CashTokensFullView;
