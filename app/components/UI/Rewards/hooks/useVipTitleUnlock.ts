import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import Engine from '../../../../core/Engine';

const VIP_UNLOCK_TAP_COUNT = 3;
const VIP_UNLOCK_TAP_WINDOW_MS = 3000;

/**
 * Hidden VIP unlock: 3 taps on the title within 3s, once per dashboard visit,
 * only attempted when the user isn't already VIP. A non-null
 * getVIPDashboard response means the backend considers them VIP-eligible,
 * so the controller flips the cached subscription flag locally.
 *
 * @param options - The subscription the unlock reads, and whether it is VIP already.
 * @param options.subscriptionId - Active Rewards subscription, or null when not subscribed.
 * @param options.isVipEnabled - Whether the subscription already has VIP.
 * @returns The handler to attach to the dashboard title.
 */
export function useVipTitleUnlock({
  subscriptionId,
  isVipEnabled,
}: {
  subscriptionId: string | null | undefined;
  isVipEnabled: boolean;
}): () => void {
  const vipUnlockTapCountRef = useRef(0);
  const vipUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vipUnlockTriggeredRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      vipUnlockTapCountRef.current = 0;
      vipUnlockTriggeredRef.current = false;
      return () => {
        if (vipUnlockTimerRef.current) {
          clearTimeout(vipUnlockTimerRef.current);
          vipUnlockTimerRef.current = null;
        }
        vipUnlockTapCountRef.current = 0;
      };
    }, []),
  );

  return useCallback(() => {
    if (isVipEnabled || vipUnlockTriggeredRef.current || !subscriptionId) {
      return;
    }
    const unlockSubscriptionId = subscriptionId;

    vipUnlockTapCountRef.current += 1;

    if (vipUnlockTimerRef.current) {
      clearTimeout(vipUnlockTimerRef.current);
    }
    vipUnlockTimerRef.current = setTimeout(() => {
      vipUnlockTapCountRef.current = 0;
      vipUnlockTimerRef.current = null;
    }, VIP_UNLOCK_TAP_WINDOW_MS);

    if (vipUnlockTapCountRef.current < VIP_UNLOCK_TAP_COUNT) {
      return;
    }

    vipUnlockTriggeredRef.current = true;
    vipUnlockTapCountRef.current = 0;
    if (vipUnlockTimerRef.current) {
      clearTimeout(vipUnlockTimerRef.current);
      vipUnlockTimerRef.current = null;
    }

    void (async () => {
      try {
        // The controller flips `subscription.features.vip.enabled` as a side
        // effect when the VIP dashboard fetch returns a non-null payload, so
        // calling this is enough to update the icon visibility.
        await Engine.controllerMessenger.call(
          'RewardsController:getVIPDashboard',
          unlockSubscriptionId,
        );
      } catch {
        // Network/other error — leave the flag as-is. The easter-egg can be
        // retried by re-entering the dashboard.
        vipUnlockTriggeredRef.current = false;
      }
    })();
  }, [isVipEnabled, subscriptionId]);
}

export default useVipTitleUnlock;
