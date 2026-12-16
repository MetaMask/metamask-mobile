import type { WalletOptions } from '@metamask/wallet';
import { trace } from '../../../../util/trace';
import { MetaMetricsEvents } from '../../../Analytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import type { AnalyticsTrackingEvent as PackageAnalyticsTrackingEvent } from '@metamask/analytics-controller';
import type { AccountTreeControllerInitMessenger } from '../../../../multichain-accounts/messengers/account-tree-controller-messenger';

/**
 * Provide Mobile callbacks to the Wallet-owned AccountTreeController.
 *
 * @param initMessenger - The messenger for analytics events.
 * @returns The account tree controller options.
 */
export function getAccountTreeControllerInstanceOptions(
  initMessenger: AccountTreeControllerInitMessenger,
): NonNullable<WalletOptions['instanceOptions']['accountTreeController']> {
  return {
    // @ts-expect-error Controller uses string for names rather than enum
    trace,
    backupAndSync: {
      onBackupAndSyncEvent: (event) => {
        try {
          const analyticsEvent = AnalyticsEventBuilder.createEventBuilder(
            MetaMetricsEvents.PROFILE_ACTIVITY_UPDATED.category,
          )
            .addProperties(event)
            .build();

          // Cast needed until @metamask/analytics-controller removes saveDataRecording from its AnalyticsTrackingEvent
          initMessenger.call(
            'AnalyticsController:trackEvent',
            analyticsEvent as unknown as PackageAnalyticsTrackingEvent,
          );
        } catch (error) {
          // Analytics tracking failures should not break account tree functionality
          // Error is logged but not thrown
        }
      },
    },
  };
}
