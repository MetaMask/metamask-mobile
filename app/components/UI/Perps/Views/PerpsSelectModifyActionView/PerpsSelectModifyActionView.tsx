import React, { useCallback, useEffect, useRef } from 'react';
import {
  CommonActions,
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
  const source =
    route.params?.source ?? PERPS_EVENT_VALUE.SOURCE.POSITION_SCREEN;
  const internalSheetRef = useRef<BottomSheetRef>(null);
  const sheetRef = externalSheetRef || internalSheetRef;
  const { navigateToOrder, navigateToClosePosition } = usePerpsNavigation();
  const isRoute = !externalSheetRef;
  // Route mode: set once an action has started navigating to the next screen.
  const isLeavingForActionRef = useRef(false);
  const hasGoneBackRef = useRef(false);

  const handleClose = useCallback(() => {
    if (!isRoute) {
      onExternalClose?.();
      return;
    }
    // The sheet reports its close twice (close handler and post-close
    // callback); a second goBack would pop the screen beneath.
    if (hasGoneBackRef.current) return;
    hasGoneBackRef.current = true;
    navigation.goBack();
  }, [navigation, isRoute, onExternalClose]);

  // Route mode: opened from outside Perps, this sheet is the first screen of
  // the Perps modal stack, and going back from there pops the whole stack,
  // including the screen the action opens. So it stays until that screen is
  // on top (adding builds the transaction first), then removes only itself.
  useEffect(() => {
    if (!isRoute) return undefined;
    return navigation.addListener('blur', () => {
      if (!isLeavingForActionRef.current) return;
      navigation.dispatch((state) => {
        const routes = state.routes.filter((r) => r.key !== route.key);
        return CommonActions.reset({
          ...state,
          routes,
          index: routes.length - 1,
        });
      });
    });
  }, [isRoute, navigation, route.key]);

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

      // Navigate BEFORE closing (prevents navigation loss from component unmounting)
      switch (action) {
        case 'add_to_position':
          // Open trade screen in same direction with existing position context
          {
            const direction = parseFloat(position.size) > 0 ? 'long' : 'short';
            navigateToOrder({
              direction,
              asset: position.symbol,
              ...(position.providerId
                ? { providerId: position.providerId }
                : {}),
              existingPosition: position, // Pass position to maintain leverage consistency
              hideTPSL: true, // Hide TP/SL when adding to existing position
              source,
              ...(useBottomSheet ? { useBottomSheet: true } : {}),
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

            navigateToOrder({
              direction: oppositeDirection,
              asset: position.symbol,
              ...(position.providerId
                ? { providerId: position.providerId }
                : {}),
              amount: positionSize.toString(),
              leverage: positionLeverage,
              source,
              ...(useBottomSheet ? { useBottomSheet: true } : {}),
            });
          }
          break;
      }

      // Route mode leaves through the blur listener above instead.
      if (!isRoute) {
        // Close bottom sheet AFTER navigation is triggered
        sheetRef.current?.onCloseBottomSheet(handleClose);
      }
    },
    [
      isRoute,
      position,
      navigateToOrder,
      navigateToClosePosition,
      onReversePosition,
      sheetRef,
      handleClose,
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
