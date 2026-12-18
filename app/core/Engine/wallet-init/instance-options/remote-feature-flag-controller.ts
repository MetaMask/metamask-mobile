import {
  ClientConfigApiService,
  ClientType,
} from '@metamask/remote-feature-flag-controller';
import type { WalletOptions } from '@metamask/wallet';
import { store } from '../../../../store';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import {
  getFeatureFlagAppDistribution,
  getFeatureFlagAppEnvironment,
} from '../../controllers/remote-feature-flag-controller';
import {
  getBaseSemVerVersion,
  getEffectiveAppVersion,
} from '../../../../util/version';
import AppConstants from '../../../AppConstants';
import type { RootMessenger } from '../../types';

type RemoteFeatureFlagControllerInstanceOptions =
  WalletOptions['instanceOptions']['remoteFeatureFlagController'];

/**
 * @param options.messenger - Root messenger; resolves the MetaMetrics id and
 * canonical profile id lazily at fetch / init time.
 * @param options.state - Initial wallet state; `prevClientVersion` is read from
 * the persisted `AppMetadataController` so the controller can invalidate cached
 * flags when the client version changes between sessions.
 */
export function getRemoteFeatureFlagControllerInstanceOptions({
  messenger,
  state,
}: {
  messenger: RootMessenger;
  state: NonNullable<WalletOptions['state']>;
}): RemoteFeatureFlagControllerInstanceOptions {
  const clientConfigApiService = new ClientConfigApiService({
    fetch,
    config: {
      client: ClientType.Mobile,
      environment: getFeatureFlagAppEnvironment(),
      distribution: getFeatureFlagAppDistribution(),
    },
  });

  // TEMP (Lighter RC test branch): hardcode the Lighter and multi-provider
  // flags that are on in the EXP LaunchDarkly environment but off in RC.
  // Core reads them from RemoteFeatureFlagController state, so patching the
  // fetched response covers both Mobile selectors and Core. Do not merge.
  const fetchRemoteFeatureFlags =
    clientConfigApiService.fetchRemoteFeatureFlags.bind(clientConfigApiService);
  clientConfigApiService.fetchRemoteFeatureFlags = async () => {
    const response = await fetchRemoteFeatureFlags();
    return {
      ...response,
      remoteFeatureFlags: {
        ...response.remoteFeatureFlags,
        perpsLighterProviderEnabled: {
          enabled: true,
          minimumVersion: '8.10.0',
        },
        perpsMultiProviderModeEnabled: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      },
    };
  };

  return {
    clientConfigApiService,
    // Apply default feature flag values here.
    defaultFeatureFlags: {
      // Example:
      // 'feature-flag-name': true,
    },
    // Flags that are used in flows prior to authentication should be added here.
    metaMetricsFlags: [
      // Example:
      // 'feature-flag-name',
    ],
    getMetaMetricsId: () =>
      messenger.call('AnalyticsController:getState').analyticsId,
    getCanonicalProfileId: () => {
      const { srpSessionData } = messenger.call(
        'AuthenticationController:getState',
      );

      return (
        Object.entries(srpSessionData ?? {})?.[0]?.[1]?.profile
          ?.canonicalProfileId ?? ''
      );
    },
    clientVersion: getEffectiveAppVersion(),
    fetchInterval: __DEV__
      ? 1000
      : AppConstants.FEATURE_FLAGS_API.DEFAULT_FETCH_INTERVAL,
    prevClientVersion: getPrevClientVersion(
      state?.AppMetadataController?.currentAppVersion,
    ),
    // Initial value only (set once at construction); the startup fetch lives
    // in Engine. `selectBasicFunctionalityEnabled` reads Redux settings, not
    // wallet `state`.
    disabled: !selectBasicFunctionalityEnabled(store.getState()),
  };
}

/**
 * `AppMetadataController` persists the native app version, which an OTA
 * hotfix does not change. When it still matches the current native version,
 * map it to the effective (OTA-aware) version so the controller does not see
 * a version change, and drop its flag cache, on every launch.
 *
 * @param persistedAppVersion - `AppMetadataController.currentAppVersion`.
 * @returns The previous client version to compare against `clientVersion`.
 */
function getPrevClientVersion(
  persistedAppVersion: unknown,
): string | undefined {
  if (typeof persistedAppVersion !== 'string') {
    return undefined;
  }

  return persistedAppVersion === getBaseSemVerVersion()
    ? getEffectiveAppVersion()
    : persistedAppVersion;
}
