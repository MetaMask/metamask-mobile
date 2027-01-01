import {
  useNavigation,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSelector, useStore } from 'react-redux';
import Routes from '../../../../constants/navigation/Routes';
import type { RootState } from '../../../../reducers';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import { useComplianceGate } from '../../Compliance';
import PerpsBottomSheetTooltip from '../../Perps/components/PerpsBottomSheetTooltip';
import { selectPerpsEnabledFlag } from '../../Perps/selectors/featureFlags';
import { selectPerpsEligibility } from '../../Perps/selectors/perpsController';
import type { PerpsModalsNavigationParamList } from '../../Perps/types/navigation';
import ModalSafeAreaProvider from '../../../../component-library/components-temp/ModalSafeAreaProvider';
import type { PerpDirection } from '../utils/perp';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';
import { useSocialFeedSurface } from '../SocialFeedSurface';
import { socialFeedSurfaceOrderSource } from '../socialFeedOrderSource';

export const SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID =
  'social-v1-feed-copy-trade-geo-block';

export interface OpenPerpsOrderParams {
  direction: PerpDirection;
  /** Market as the Perps order sheet names it (HIP-3 `xyz:` prefix kept). */
  asset: string;
  leverage?: number;
  /** Social V1 post being copied, when the order should be attributed. */
  copyTradeOrigin?: CopyTradeOrigin;
  isCopyTrade?: boolean;
}

export interface UseOpenPerpsOrderOptions {
  /**
   * Runs the navigation. Lets a caller that is itself a sheet close first and
   * navigate once it is gone. Defaults to navigating immediately.
   */
  runNavigation?: (navigate: () => void) => void;
  /**
   * Feed surface that opened the order. Overrides the surrounding feed
   * location. Omitted on a non-feed surface stays `trader_feed`.
   */
  source?: string;
}

/** Screens of the transparent Perps modal stack that open over this page. */
export type PerpsModalScreen =
  | typeof Routes.PERPS.ORDER_REDIRECT
  | typeof Routes.PERPS.SELECT_MODIFY_ACTION
  | typeof Routes.PERPS.CLOSE_POSITION;

export type OpenPerpsModal = <Screen extends PerpsModalScreen>(
  screen: Screen,
  params: PerpsModalsNavigationParamList[Screen],
) => void;

export interface UseOpenPerpsOrderResult {
  openPerpsOrder: (params: OpenPerpsOrderParams) => void;
  /**
   * Opens a Perps modal screen behind the same compliance and geo checks as
   * the order sheet.
   */
  openPerpsModal: OpenPerpsModal;
  /** Render next to the trigger: the geo block shown to an ineligible trader. */
  geoBlockSheet: React.ReactNode;
}

/**
 * Opens the Perps order sheet for a market. The compliance gate runs first and
 * shows the access-restricted modal on its own when the wallet is blocked.
 * Inside the gate, an ineligible region gets the geo block; otherwise the
 * perps order redirect in the transparent Perps modal stack brings the
 * websocket up and opens the trade bottom sheet over the current page.
 * Does nothing while the Perps kill switch is off; callers hide their trigger.
 */
export const useOpenPerpsOrder = ({
  runNavigation,
  source,
}: UseOpenPerpsOrderOptions = {}): UseOpenPerpsOrderResult => {
  const navigation = useNavigation();
  const surface = useSocialFeedSurface();
  const orderSource =
    source ?? socialFeedSurfaceOrderSource(surface.location) ?? 'trader_feed';
  const store = useStore<RootState>();
  const isEligible = useSelector(selectPerpsEligibility);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
  const { gate } = useComplianceGate(selectedAddress ?? '');
  const [isGeoBlockVisible, setIsGeoBlockVisible] = useState(false);

  // The modal stack is transparent, so its screens open over this page rather
  // than on top of a Perps screen.
  const openPerpsModal = useCallback<OpenPerpsModal>(
    (screen, params) => {
      // Read when needed: the compliance check, onboarding and closing sheets
      // all delay the navigation past this render.
      const isPerpsEnabled = () => selectPerpsEnabledFlag(store.getState());
      if (!isPerpsEnabled()) {
        return;
      }
      const open = (): Promise<void> => {
        if (!isPerpsEnabled()) {
          return Promise.resolve();
        }
        if (!isEligible) {
          setIsGeoBlockVisible(true);
          return Promise.resolve();
        }
        // TypeScript cannot narrow the generic screen against the
        // discriminated nested-navigator params, so the pair is widened here.
        const navigate = () => {
          if (!isPerpsEnabled()) {
            return;
          }
          navigation.navigate(Routes.PERPS.MODALS.ROOT, {
            screen,
            params,
          } as NavigatorScreenParams<PerpsModalsNavigationParamList>);
        };
        if (runNavigation) {
          runNavigation(navigate);
        } else {
          navigate();
        }
        return Promise.resolve();
      };
      gate(open).catch(() => undefined);
    },
    [gate, isEligible, navigation, runNavigation, store],
  );

  // After submit we stay here; the same Perps toasts report the order.
  const openPerpsOrder = useCallback(
    ({
      direction,
      asset,
      leverage,
      copyTradeOrigin,
      isCopyTrade,
    }: OpenPerpsOrderParams) =>
      openPerpsModal(Routes.PERPS.ORDER_REDIRECT, {
        direction,
        asset,
        leverage,
        source: orderSource,
        stayOnCurrentScreen: true,
        ...(copyTradeOrigin ? { copyTradeOrigin } : {}),
        ...(isCopyTrade ? { isCopyTrade: true } : {}),
      }),
    [openPerpsModal, orderSource],
  );

  const closeGeoBlock = useCallback(() => setIsGeoBlockVisible(false), []);

  // Callers sit inside lists or sheets, so the tooltip is hoisted into a Modal
  // the same way Market Insights does; the View wrapper keeps Android from
  // freezing.
  const geoBlockSheet = isGeoBlockVisible ? (
    <View>
      <Modal visible transparent animationType="none" statusBarTranslucent>
        <ModalSafeAreaProvider>
          <PerpsBottomSheetTooltip
            isVisible
            onClose={closeGeoBlock}
            contentKey="geo_block"
            testID={SOCIAL_FEED_COPY_TRADE_GEO_BLOCK_TEST_ID}
          />
        </ModalSafeAreaProvider>
      </Modal>
    </View>
  ) : null;

  return { openPerpsOrder, openPerpsModal, geoBlockSheet };
};
