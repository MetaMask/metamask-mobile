/**
 * Integration test — marketing consent.
 *
 * Exercises the real client consent chain with only the network/storage
 * boundaries mocked: the Redux security preference and the real
 * `marketingAttribution` sagas, the real `MarketingConsentSyncService` AUS
 * sync, and the real `AnalyticsController` consent state machine and its
 * `identify` / `trackEvent` consent gating.
 */

import {
  analyticsControllerSelectors,
  type AnalyticsControllerState,
} from '@metamask/analytics-controller';

import { setDataCollectionForMarketing } from '../../../../app/actions/security';
import { saveAttribution } from '../../../../app/core/redux/slices/attribution';
import { UserProfileProperty } from '../../../../app/util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import {
  AUTH_SERVER_MARKETING_OPT_IN_URL,
  buildMarketingConsentHarness,
  HARNESS_ANALYTICS_ID,
  HARNESS_SEEDLESS_ACCESS_TOKEN,
  type MarketingConsentHarness,
} from './marketing-consent';

const hasMarketingConsentTrait = {
  [UserProfileProperty.HAS_MARKETING_CONSENT]: true,
};

function controllerConsent(harness: MarketingConsentHarness) {
  const state = harness.analyticsController.state;
  return {
    optedInToMarketing:
      analyticsControllerSelectors.selectOptedInToMarketing(state),
    decisionMade:
      analyticsControllerSelectors.selectMarketingConsentDecisionMade(state),
    optedIn: analyticsControllerSelectors.selectOptedIn(state),
  };
}

async function waitForControllerConsent(
  harness: MarketingConsentHarness,
  expected: { optedInToMarketing?: boolean; decisionMade?: boolean },
) {
  await harness.waitFor(() => {
    const consent = controllerConsent(harness);
    return (
      (expected.optedInToMarketing === undefined ||
        consent.optedInToMarketing === expected.optedInToMarketing) &&
      (expected.decisionMade === undefined ||
        consent.decisionMade === expected.decisionMade)
    );
  });
}

describe('Marketing consent — integration', () => {
  describe('consent persistence (security slice ↔ AnalyticsController ↔ AUS)', () => {
    it('persists a marketing opt-in and syncs to AUS through the production saga wiring', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness();

      // Act
      harness.store.dispatch(setDataCollectionForMarketing(true));

      // Assert
      await waitForControllerConsent(harness, {
        optedInToMarketing: true,
        decisionMade: true,
      });
      await harness.waitFor(
        () => harness.mocks.aus.putMarketingConsent.mock.calls.length > 0,
      );
      expect(controllerConsent(harness)).toEqual({
        optedInToMarketing: true,
        decisionMade: true,
        optedIn: false,
      });
      expect(harness.mocks.aus.putMarketingConsent).toHaveBeenCalledWith(
        { marketingConsentEnabled: true },
        'mobile',
      );
      expect(harness.store.getState().security.dataCollectionForMarketing).toBe(
        true,
      );
      expect(
        (
          harness.store.getState().engine.backgroundState
            .AnalyticsController as AnalyticsControllerState
        ).optedInToMarketing,
      ).toBe(true);
    });

    it('persists a marketing opt-out, clears attribution, and syncs to AUS', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness();
      harness.store.dispatch(
        saveAttribution({ utm_source: 'test-campaign', utm_medium: 'cpc' }),
      );
      harness.store.dispatch(setDataCollectionForMarketing(true));
      await waitForControllerConsent(harness, { optedInToMarketing: true });
      expect(harness.store.getState().attribution.attribution).not.toBeNull();

      // Act
      harness.store.dispatch(setDataCollectionForMarketing(false));
      await waitForControllerConsent(harness, {
        optedInToMarketing: false,
        decisionMade: true,
      });
      await harness.waitFor(() =>
        harness.mocks.aus.putMarketingConsent.mock.calls.some(
          ([payload]) => payload?.marketingConsentEnabled === false,
        ),
      );

      // Assert
      expect(controllerConsent(harness)).toEqual({
        optedInToMarketing: false,
        decisionMade: true,
        optedIn: false,
      });
      expect(harness.mocks.aus.putMarketingConsent).toHaveBeenCalledWith(
        { marketingConsentEnabled: false },
        'mobile',
      );
      expect(harness.store.getState().security.dataCollectionForMarketing).toBe(
        false,
      );
      expect(harness.store.getState().attribution.attribution).toBeNull();
    });
  });

  describe('has_marketing_consent trait — the AND rule', () => {
    it('suppresses the consent trait while MetaMetrics is opted out and delivers it once MetaMetrics is on', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness();
      harness.store.dispatch(setDataCollectionForMarketing(true));
      await waitForControllerConsent(harness, { optedInToMarketing: true });

      // Act — consent granted, MetaMetrics still opted out
      harness.analytics.identify(hasMarketingConsentTrait);
      // The consent op queued behind the identify settles the FIFO queue,
      // so its completion proves the identify was processed and dropped.
      await harness.analytics.resetMarketingConsentDecision();

      // Assert — the trait never reached the platform adapter
      expect(harness.mocks.platformAdapter.identify).not.toHaveBeenCalled();

      // Act — opt into MetaMetrics and repeat the identify
      await harness.analytics.optIn();
      harness.analytics.identify(hasMarketingConsentTrait);
      await harness.waitFor(
        () => harness.mocks.platformAdapter.identify.mock.calls.length > 0,
      );

      // Assert — the trait flows with the analytics identity and consent context
      const [userId, traits, context] =
        harness.mocks.platformAdapter.identify.mock.calls[0];
      expect(userId).toBe(HARNESS_ANALYTICS_ID);
      expect(traits).toEqual(hasMarketingConsentTrait);
      expect(context).toEqual(
        expect.objectContaining({
          consent: expect.objectContaining({
            categoryPreferences: expect.objectContaining({ product: true }),
          }),
        }),
      );
    });
  });

  describe('remote consent sync (Authenticated User Storage)', () => {
    it('turns off AUS marketing notification channels before saving an opt-out to AUS', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness({
        remoteMarketingConsent: { marketingConsentEnabled: true },
      });
      const existingPreferences = {
        walletActivity: {
          inAppNotificationsEnabled: true,
          pushNotificationsEnabled: true,
          accounts: [],
        },
        marketing: {
          inAppNotificationsEnabled: true,
          pushNotificationsEnabled: true,
        },
      };
      harness.mocks.aus.getNotificationPreferences.mockResolvedValue(
        existingPreferences,
      );

      // Act
      await harness.marketingConsentSyncService.setMarketingConsent(false);

      // Assert
      expect(harness.mocks.aus.putNotificationPreferences).toHaveBeenCalledWith(
        {
          ...existingPreferences,
          marketing: {
            inAppNotificationsEnabled: false,
            pushNotificationsEnabled: false,
          },
        },
        'mobile',
      );
      expect(harness.mocks.aus.putMarketingConsent).toHaveBeenCalledWith(
        { marketingConsentEnabled: false },
        'mobile',
      );
      expect(
        harness.mocks.aus.putNotificationPreferences.mock
          .invocationCallOrder[0],
      ).toBeLessThan(
        harness.mocks.aus.putMarketingConsent.mock.invocationCallOrder[0],
      );
    });

    it('reverts local consent to AUS when saving a consent change fails', async () => {
      // Arrange — AUS holds opt-in and rejects the opt-out write
      const harness = await buildMarketingConsentHarness({
        remoteMarketingConsent: { marketingConsentEnabled: true },
      });
      await waitForControllerConsent(harness, {
        optedInToMarketing: true,
        decisionMade: true,
      });
      harness.mocks.aus.putMarketingConsent.mockRejectedValueOnce(
        new Error('AUS write failed'),
      );

      // Act
      await expect(
        harness.marketingConsentSyncService.setMarketingConsent(false),
      ).rejects.toThrow('AUS write failed');

      // Assert — AUS remains the source of truth and local consent is restored
      await waitForControllerConsent(harness, {
        optedInToMarketing: true,
        decisionMade: true,
      });
      expect(controllerConsent(harness)).toEqual({
        optedInToMarketing: true,
        decisionMade: true,
        optedIn: false,
      });
    });
  });

  describe('remote consent sync (seedless auth server)', () => {
    it('writes the opt-in decision to the auth server with the seedless access token', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness();

      // Act
      await harness.oauthService.updateMarketingOptInStatus(true);

      // Assert
      expect(harness.mocks.getAccessToken).toHaveBeenCalledTimes(1);
      const calls = harness.marketingOptInCalls();
      expect(calls).toHaveLength(1);
      const remoteCall = calls[0];
      expect(remoteCall.url).toBe(AUTH_SERVER_MARKETING_OPT_IN_URL);
      expect(remoteCall.method).toBe('POST');
      expect(remoteCall.headers).toEqual(
        expect.objectContaining({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${HARNESS_SEEDLESS_ACCESS_TOKEN}`,
        }),
      );
      expect(JSON.parse(remoteCall.body)).toEqual({ opt_in_status: true });
    });

    it('keeps local consent intact when the auth-server write fails', async () => {
      // Arrange
      const harness = await buildMarketingConsentHarness();
      harness.store.dispatch(setDataCollectionForMarketing(false));
      await waitForControllerConsent(harness, {
        optedInToMarketing: false,
        decisionMade: true,
      });
      harness.setAuthServerResponse({ postStatus: 500 });

      // Act — the remote opt-out write fails; production callers catch this
      await expect(
        harness.oauthService.updateMarketingOptInStatus(false),
      ).rejects.toThrow('Failed to update marketing opt-in status: 500');

      // Assert — local state stays opted out
      expect(controllerConsent(harness)).toEqual({
        optedInToMarketing: false,
        decisionMade: true,
        optedIn: false,
      });
      expect(harness.store.getState().security.dataCollectionForMarketing).toBe(
        false,
      );
    });
  });

  describe('restart rehydration', () => {
    it('rehydrates consent from persisted state and still applies the AND rule', async () => {
      // Arrange — previous session: marketing consent + MetaMetrics opted in
      const previousSession = await buildMarketingConsentHarness();
      previousSession.store.dispatch(setDataCollectionForMarketing(true));
      await previousSession.analytics.optIn();
      await waitForControllerConsent(previousSession, {
        optedInToMarketing: true,
      });
      await previousSession.waitFor(
        () =>
          previousSession.mocks.aus.putMarketingConsent.mock.calls.length > 0,
      );
      const persistedControllerState: Partial<AnalyticsControllerState> =
        previousSession.analyticsController.state;
      const persistedSecurityState = previousSession.store.getState().security;

      // Act — restart with the persisted slices and the synced AUS record
      const harness = await buildMarketingConsentHarness({
        persistedControllerState,
        persistedSecurityState,
        remoteMarketingConsent: { marketingConsentEnabled: true },
      });

      // Assert — both surfaces rehydrate the consent decision
      expect(controllerConsent(harness)).toEqual({
        optedInToMarketing: true,
        decisionMade: true,
        optedIn: true,
      });
      expect(harness.store.getState().security.dataCollectionForMarketing).toBe(
        true,
      );

      // The rehydrated consent still drives delivery under the AND rule
      harness.analytics.identify(hasMarketingConsentTrait);
      await harness.waitFor(
        () => harness.mocks.platformAdapter.identify.mock.calls.length > 0,
      );
      const [, traits] = harness.mocks.platformAdapter.identify.mock.calls[0];
      expect(traits).toEqual(hasMarketingConsentTrait);
    });
  });
});
