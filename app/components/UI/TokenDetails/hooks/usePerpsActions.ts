import { useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector, useStore } from 'react-redux';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { RootState } from '../../../../reducers';
import {
  usePerpsMarketForAsset,
  type UsePerpsMarketForAssetResult,
} from '../../Perps/hooks/usePerpsMarketForAsset';
import Routes from '../../../../constants/navigation/Routes';
import type { TokenDetailsRouteParams } from '../constants/constants';
import { selectPerpsEnabledFlag } from '../../Perps/selectors/featureFlags';
import { useIsPerpsProModeActive } from '../../Perps/utils/perpsModeSwitch';
import type { TransactionActiveAbTestEntry } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import {
  PERPS_EVENT_VALUE,
  type OrderDirection,
} from '@metamask/perps-controller';

export interface UsePerpsActionsParams {
  /** Token symbol, or null to skip the perps market check */
  symbol: string | null;
  token?: Pick<TokenDetailsRouteParams, 'rwaData'>;
  /** Homepage / explicit flow tests for Transaction Added attribution */
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
}

export interface UsePerpsActionsResult extends UsePerpsMarketForAssetResult {
  /** Handler to navigate to perps order view with direction, undefined if no market exists */
  handlePerpsAction: ((direction: OrderDirection) => void) | undefined;
}

/**
 * usePerpsActions Hook
 *
 * Provides navigation handlers for opening long/short perps positions
 * from the token details screen.
 *
 * Navigation flow (Lite mode):
 * 1. User clicks Long/Short button in Token Details
 * 2. Navigate to PerpsOrderRedirect (inside the transparent Perps modal stack so WebSocket initializes and the Trade sheet opens over Token Details)
 * 3. PerpsOrderRedirect waits for connection, calls depositWithOrder()
 * 4. PerpsOrderRedirect navigates to confirmation screen with transaction ready
 *
 * This pattern is necessary because:
 * - Token Details is OUTSIDE the Perps stack
 * - depositWithOrder() requires WebSocket to be initialized
 * - WebSocket only initializes inside PerpsConnectionProvider (wraps Perps stack)
 *
 * In Pro mode the order form lives on the market screen itself, so Long/Short
 * opens that screen with the side preselected rather than the Lite one-click
 * order flow.
 *
 * With the Perps kill switch off it reports no market and makes no lookup.
 *
 * @param params - Token symbol (pass null to disable perps market lookup)
 * @returns Object with hasPerpsMarket, marketData, isLoading, error, handlePerpsAction
 */
export const usePerpsActions = ({
  symbol,
  token,
  transactionActiveAbTests,
}: UsePerpsActionsParams): UsePerpsActionsResult => {
  const navigation = useNavigation<AppNavigationProp>();
  const store = useStore<RootState>();
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const isProModeActive = useIsPerpsProModeActive();

  const rwaTicker = token?.rwaData?.ticker;
  const perpSymbol = rwaTicker?.length ? rwaTicker : (symbol ?? '');

  const market = usePerpsMarketForAsset(
    isPerpsEnabled ? perpSymbol : null,
    Boolean(rwaTicker),
  );
  // The lookup hook clears its state in an effect, so mask a market found
  // before the kill switch was turned off.
  const hasPerpsMarket = isPerpsEnabled && market.hasPerpsMarket;
  const marketData = isPerpsEnabled ? market.marketData : null;
  const isLoading = isPerpsEnabled && market.isLoading;
  const { error } = market;

  const navigateToOrder = useCallback(
    (direction: OrderDirection) => {
      // Read now: the compliance check can finish after Perps is turned off.
      if (!marketData || !selectPerpsEnabledFlag(store.getState())) return;

      // Pro mode places orders from the inline form on the market screen, so
      // the one-click Lite order flow would drop the user into the wrong
      // experience. Open the Pro market with the side preselected instead.
      if (isProModeActive) {
        navigation.navigate(Routes.PERPS.ROOT, {
          screen: Routes.PERPS.MARKET_DETAILS,
          params: {
            market: marketData,
            direction,
            source: PERPS_EVENT_VALUE.SOURCE.ASSET_DETAIL_SCREEN,
            ...(transactionActiveAbTests?.length
              ? { transactionActiveAbTests }
              : {}),
          },
        });
        return;
      }

      // The modal stack is transparent, so the Trade sheet opens over Token
      // Details instead of on top of an empty Perps screen. After submit the
      // sheet dismisses back here; the Perps toasts report the order.
      navigation.navigate(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.ORDER_REDIRECT,
        params: {
          direction,
          asset: marketData.symbol,
          stayOnCurrentScreen: true,
          ...(transactionActiveAbTests?.length
            ? { transactionActiveAbTests }
            : {}),
        },
      });
    },
    [navigation, marketData, isProModeActive, store, transactionActiveAbTests],
  );

  return useMemo(
    () => ({
      hasPerpsMarket,
      marketData,
      isLoading,
      error,
      handlePerpsAction: hasPerpsMarket ? navigateToOrder : undefined,
    }),
    [hasPerpsMarket, marketData, isLoading, error, navigateToOrder],
  );
};
