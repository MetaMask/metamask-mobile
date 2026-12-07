import React, { useCallback, useEffect, useRef } from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type Position,
} from '@metamask/perps-controller';
import type { PerpsNavigationParamList } from '../../types/navigation';
import PerpsModifyActionSheet, {
  type ModifyAction,
} from '../../components/PerpsModifyActionSheet';
import { usePerpsNavigation } from '../../hooks/usePerpsNavigation';
import { type BottomSheetRef } from '@metamask/design-system-react-native';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';

interface PerpsSelectModifyActionViewProps {
  sheetRef?: React.RefObject<BottomSheetRef | null>;
  position?: Position;
  onClose?: () => void;
  onReversePosition?: (position: Position) => void;
  testID?: string;
  useBottomSheet?: boolean;
}

const PerpsSelectModifyActionView: React.FC<
  PerpsSelectModifyActionViewProps
> = ({
  sheetRef: externalSheetRef,
  position: positionProp,
  onClose: onExternalClose,
  onReversePosition,
  testID,
  useBottomSheet: useBottomSheetProp,
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<PerpsNavigationParamList, 'PerpsSelectModifyAction'>>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  // Support both props and route params
  const position = positionProp || route.params?.position;
  const useBottomSheet =
    useBottomSheetProp ?? route.params?.useBottomSheet ?? false;
  const isRoute = !externalSheetRef;
  // Inline, `route` is the host screen, whose own `source` must not leak in.
  const routeParams = isRoute ? route.params : undefined;
  const source =
    routeParams?.source ?? PERPS_EVENT_VALUE.SOURCE.POSITION_SCREEN;
  const stayOnCurrentScreen = routeParams?.stayOnCurrentScreen ?? false;
  const internalSheetRef = useRef<BottomSheetRef>(null);
  const sheetRef = externalSheetRef || internalSheetRef;
  const { navigateToOrder, navigateToClosePosition } = usePerpsNavigation();
  // Route mode: set once an action has started navigating to the next screen.
  const isLeavingForActionRef = useRef(false);
  // Route mode: set once that screen covers this sheet.
  const isCoveredRef = useRef(false);
  // Route mode: dismissed while the order was still being prepared.
  const isCloseRequestedRef = useRef(false);
  const hasGoneBackRef = useRef(false);

  const goBackOnce = useCallback(() => {
    // The sheet reports its close twice (close handler and post-close
    // callback); a second goBack would pop the screen beneath.
    if (hasGoneBackRef.current) return;
    hasGoneBackRef.current = true;
    navigation.goBack();
  }, [navigation]);

  const handleClose = useCallback(() => {
    if (!isRoute) {
      onExternalClose?.();
      return;
    }
    // Hiding the covered sheet also reports a close; leaving waits for focus.
    if (isCoveredRef.current) return;
    // Leaving now would strand the order being prepared: its confirmation
    // could no longer open. The sheet has already hidden itself, so wait for
    // the outcome instead.
    if (isLeavingForActionRef.current) {
      isCloseRequestedRef.current = true;
      return;
    }
    goBackOnce();
  }, [isRoute, onExternalClose, goBackOnce]);

  // Route mode: on success the blur/focus listeners below take over.
  const handleOrderSettled = useCallback(
    (opened: boolean) => {
      if (opened) return;
      isLeavingForActionRef.current = false;
      if (isCloseRequestedRef.current) goBackOnce();
    },
    [goBackOnce],
  );

  // Route mode: this sheet can be the first screen of the Perps modal stack
  // (opened from outside Perps). Going back from there pops the whole stack,
  // and removing it from beneath the confirmation the action opens drops that
  // confirmation's transaction. So it stays beneath the next screen: hidden
  // once covered, and leaving when that screen closes and it is shown again.
  useEffect(() => {
    if (!isRoute) return undefined;
    const unsubscribeBlur = navigation.addListener('blur', () => {
      if (!isLeavingForActionRef.current || isCoveredRef.current) return;
      isCoveredRef.current = true;
      sheetRef.current?.onCloseBottomSheet();
    });
    const unsubscribeFocus = navigation.addListener('focus', () => {
      if (isCoveredRef.current) goBackOnce();
    });
    return () => {
      unsubscribeBlur();
      unsubscribeFocus();
    };
  }, [isRoute, navigation, sheetRef, goBackOnce]);

  const handleActionSelect = useCallback(
    (action: ModifyAction) => {
      if (!position || isLeavingForActionRef.current) return;

      // Track UI interaction based on action type
      const getInteractionType = () => {
        switch (action) {
          case 'add_to_position':
            return PERPS_EVENT_VALUE.INTERACTION_TYPE.INCREASE_EXPOSURE;
          case 'reduce_position':
            return PERPS_EVENT_VALUE.INTERACTION_TYPE.REDUCE_EXPOSURE;
          case 'flip_position':
            return PERPS_EVENT_VALUE.INTERACTION_TYPE.FLIP_POSITION;
          default:
            return null;
        }
      };

      const interactionType = getInteractionType();
      if (interactionType) {
        trackEvent(
          createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
            .addProperties({
              [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: interactionType,
              [PERPS_EVENT_PROPERTY.ASSET]: position.symbol,
              [PERPS_EVENT_PROPERTY.SOURCE]: source,
              [PERPS_EVENT_PROPERTY.DIRECTION]:
                parseFloat(position.size) > 0
                  ? PERPS_EVENT_VALUE.DIRECTION.LONG
                  : PERPS_EVENT_VALUE.DIRECTION.SHORT,
            })
            .build(),
        );
      }

      if (isRoute) {
        isLeavingForActionRef.current = true;
      }
      const openOrder = (params: Parameters<typeof navigateToOrder>[0]) =>
        isRoute
          ? navigateToOrder(params, { onSettled: handleOrderSettled })
          : navigateToOrder(params);

      // Navigate BEFORE closing (prevents navigation loss from component unmounting)
      switch (action) {
        case 'add_to_position':
          // Open trade screen in same direction with existing position context
          {
            const direction = parseFloat(position.size) > 0 ? 'long' : 'short';
            openOrder({
              direction,
              asset: position.symbol,
              ...(position.providerId
                ? { providerId: position.providerId }
                : {}),
              existingPosition: position, // Pass position to maintain leverage consistency
              hideTPSL: true, // Hide TP/SL when adding to existing position
              source,
              ...(useBottomSheet ? { useBottomSheet: true } : {}),
              ...(stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
            });
          }
          break;

        case 'reduce_position':
          // Open close position screen — this entry is the reduce-exposure CTA.
          navigateToClosePosition(position, source, {
            buttonClicked: PERPS_EVENT_VALUE.BUTTON_CLICKED.REDUCE_EXPOSURE,
            buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.SCREEN,
          });
          break;

        case 'flip_position':
          // If parent provides onReversePosition callback, use it (shows confirmation sheet)
          // Otherwise, navigate directly to order screen (legacy behavior)
          if (onReversePosition) {
            onReversePosition(position);
          } else {
            const oppositeDirection =
              parseFloat(position.size) > 0 ? 'short' : 'long';
            const positionSize = Math.abs(parseFloat(position.size));
            const positionLeverage = position.leverage?.value;

            openOrder({
              direction: oppositeDirection,
              asset: position.symbol,
              ...(position.providerId
                ? { providerId: position.providerId }
                : {}),
              amount: positionSize.toString(),
              leverage: positionLeverage,
              source,
              ...(useBottomSheet ? { useBottomSheet: true } : {}),
              ...(stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
            });
          }
          break;
      }

      // Route mode hides and leaves through the listeners above instead.
      if (!isRoute) {
        // Close bottom sheet AFTER navigation is triggered
        sheetRef.current?.onCloseBottomSheet(handleClose);
      }
    },
    [
      isRoute,
      stayOnCurrentScreen,
      position,
      navigateToOrder,
      navigateToClosePosition,
      onReversePosition,
      sheetRef,
      handleClose,
      handleOrderSettled,
      trackEvent,
      createEventBuilder,
      useBottomSheet,
      source,
    ],
  );

  return (
    <PerpsModifyActionSheet
      onClose={handleClose}
      position={position}
      onActionSelect={handleActionSelect}
      sheetRef={sheetRef}
      testID={testID}
    />
  );
};

export default PerpsSelectModifyActionView;
