/**
 * Shared analytics helpers for component view tests.
 * Add only what view tests need; keep spies structural so typed and untyped
 * jest spies both fit.
 */
import { MetaMetricsEvents } from '../../../app/core/Analytics';

/** Message OAuthService throws when the auth-server marketing sync fails. */
export const MARKETING_SYNC_ERROR = 'Failed to update marketing opt-in status';

interface TrackedEventSpy {
  mock: { calls: unknown[][] };
}

/** Every tracked event whose `name` matches, in call order. */
export function filterTrackedEvents(
  trackEventSpy: TrackedEventSpy,
  eventName: string,
): Record<string, unknown>[] {
  return trackEventSpy.mock.calls
    .map((call) => call[0])
    .filter(
      (event): event is Record<string, unknown> =>
        typeof event === 'object' &&
        event !== null &&
        'name' in event &&
        (event as Record<string, unknown>).name === eventName,
    );
}

/** First tracked event whose `name` matches, or undefined. */
export function findTrackedEvent(
  trackEventSpy: TrackedEventSpy,
  eventName: string,
): Record<string, unknown> | undefined {
  return filterTrackedEvents(trackEventSpy, eventName)[0];
}

/**
 * Properties of each Social UI interaction tracked on the spy, optionally
 * narrowed to one interaction type and one screen.
 */
export function interactionsOf(
  trackEventSpy: TrackedEventSpy,
  interactionType?: string,
  screenName?: string,
): Record<string, unknown>[] {
  return trackEventSpy.mock.calls
    .map(
      ([event]) =>
        event as { name?: string; properties?: Record<string, unknown> },
    )
    .filter(
      (event) =>
        event?.name === MetaMetricsEvents.SOCIAL_UI_INTERACTION.category &&
        (interactionType === undefined ||
          event.properties?.interaction_type === interactionType) &&
        (screenName === undefined ||
          event.properties?.screen_name === screenName),
    )
    .map((event) => event.properties ?? {});
}

/** True when a Logger.error call is the auth-server marketing sync failure. */
export function isMarketingSyncError(call: unknown[]): boolean {
  const [error] = call;
  return error instanceof Error && error.message.includes(MARKETING_SYNC_ERROR);
}
