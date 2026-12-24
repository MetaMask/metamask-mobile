import { analytics } from './analytics';
import { AnalyticsEventBuilder } from './AnalyticsEventBuilder';
import type { IMetaMetricsEvent } from '../../core/Analytics/MetaMetrics.types';

/**
 * Fire-and-forget analytics helper for remote connection flows
 * (WalletConnect and MetaMask Connect).
 * Never throws — a broken analytics call must not block connection handling.
 *
 * @param event - Catalog event to emit.
 * @param properties - Event properties already shaped by the caller. Must not include raw protocol identifiers such as a WalletConnect pairing topic.
 */
export function trackRemoteConnectionEvent(
  event: IMetaMetricsEvent,
  properties: Record<string, unknown>,
): void {
  try {
    analytics.trackEvent(
      AnalyticsEventBuilder.createEventBuilder(event)
        .addProperties(properties)
        .build(),
    );
  } catch {
    // Intentionally swallowed: analytics must not block connection handling.
  }
}
