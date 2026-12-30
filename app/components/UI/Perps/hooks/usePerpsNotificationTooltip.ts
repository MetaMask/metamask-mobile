import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import {
  selectIsDevicePushRegistered,
  selectIsMetaMaskPushNotificationsLoading,
} from '../../../../selectors/notifications';
import { isPushPermissionGranted } from '../../../../util/notifications/services/NotificationService';
import { selectHasPlacedFirstOrder } from '@metamask/perps-controller';
import { usePerpsSelector } from './usePerpsSelector';

export interface UsePerpsNotificationTooltipResult {
  /** Do not consume the first order until push eligibility is known. */
  isCheckingPush: boolean;
  /**
   * Whether the tooltip should be shown
   */
  shouldShowTooltip: boolean;
  /**
   * Whether the tooltip is currently visible
   */
  isVisible: boolean;
  /**
   * Function to show the tooltip
   */
  showTooltip: () => void;
  /**
   * Function to hide the tooltip
   */
  hideTooltip: () => void;
  /**
   * Function to mark first order as completed (never show tooltip again)
   */
  markFirstOrderCompleted: () => void;
  /**
   * Whether user has ever placed a successful perps order
   */
  hasPlacedFirstOrder: boolean;
}

/**
 * Hook for managing the perps notification tooltip
 *
 * Shows tooltip to encourage notifications ONLY if:
 * - User has never placed a successful perps order
 * - Device registration or live OS permission is missing
 */
export function usePerpsNotificationTooltip(): UsePerpsNotificationTooltipResult {
  const [isVisible, setIsVisible] = useState(false);

  const isDevicePushRegistered = useSelector(selectIsDevicePushRegistered);
  const isUpdatingToken = useSelector(selectIsMetaMaskPushNotificationsLoading);
  const hasPlacedFirstOrder = usePerpsSelector(selectHasPlacedFirstOrder);
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(
    null,
  );

  useEffect(() => {
    if (hasPlacedFirstOrder || !isDevicePushRegistered) {
      setPermissionGranted(null);
      return;
    }
    let cancelled = false;
    void isPushPermissionGranted().then((granted) => {
      if (!cancelled) {
        setPermissionGranted(granted);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hasPlacedFirstOrder, isDevicePushRegistered]);

  const isCheckingPush =
    !hasPlacedFirstOrder &&
    (isDevicePushRegistered ? permissionGranted === null : isUpdatingToken);
  const shouldShowTooltip =
    !hasPlacedFirstOrder &&
    !isCheckingPush &&
    (!isDevicePushRegistered || !permissionGranted);

  /**
   * Show the tooltip
   */
  const showTooltip = useCallback(() => {
    if (shouldShowTooltip) {
      setIsVisible(true);
      DevLogger.log(
        'usePerpsNotificationTooltip: Showing notification tooltip',
      );
    }
  }, [shouldShowTooltip]);

  /**
   * Hide the tooltip
   */
  const hideTooltip = useCallback(() => {
    setIsVisible(false);
    DevLogger.log('usePerpsNotificationTooltip: Hiding notification tooltip');
  }, []);

  /**
   * Mark first order as completed (never show tooltip again)
   */
  const markFirstOrderCompleted = useCallback(() => {
    const { PerpsController } = Engine.context;
    PerpsController.markFirstOrderCompleted();
    setIsVisible(false);
    DevLogger.log('usePerpsNotificationTooltip: Marked first order completed');
  }, []);

  return {
    isCheckingPush,
    shouldShowTooltip,
    isVisible,
    showTooltip,
    hideTooltip,
    markFirstOrderCompleted,
    hasPlacedFirstOrder,
  };
}
