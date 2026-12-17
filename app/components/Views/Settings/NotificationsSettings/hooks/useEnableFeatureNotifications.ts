import { useCallback, useState } from 'react';
import { useEnableNotifications } from '../../../../../util/notifications/hooks/useNotifications';
import { usePromptOsPushPermission } from '../../../../../util/notifications/hooks/usePromptOsPushPermission';
import type { FeatureNotificationsGateFeature } from '../featureNotificationsGateConfig';
import { useNotificationStoragePreferences } from './useNotificationStoragePreferences';

type Feature = FeatureNotificationsGateFeature | 'perps' | 'agenticCli';

/**
 * Explicit feature opt-in. The OS decision only controls registration on this
 * device; the user asked for both channels across devices.
 */
export function useEnableFeatureNotifications(feature: Feature) {
  const { enableNotifications, data: masterEnabled } = useEnableNotifications({
    pushPromptMode: 'dialog-or-settings',
    throwOnError: true,
  });
  const promptOsPushPermission = usePromptOsPushPermission();
  // The CLI listener is mounted globally. Only fetch on an explicit opt-in.
  const { refetch, updatePreferencesSection } =
    useNotificationStoragePreferences({
      enabled: false,
    });
  const [isEnabling, setIsEnabling] = useState(false);

  const enableFeatureNotifications = useCallback(async () => {
    setIsEnabling(true);
    try {
      const readPreferences = async () => {
        const { data, error } = await refetch();
        if (error) {
          throw error;
        }
        return data;
      };

      let preferences = masterEnabled ? await readPreferences() : null;
      if (preferences) {
        await promptOsPushPermission();
      } else {
        // The controller seeds missing preferences on first activation.
        await enableNotifications();
        preferences = await readPreferences();
      }

      const current = preferences?.[feature];
      if (!preferences || (!current && feature !== 'agenticCli')) {
        throw new Error(
          `No notification preferences found after enabling ${feature}`,
        );
      }
      if (
        current?.pushNotificationsEnabled &&
        current.inAppNotificationsEnabled
      ) {
        return;
      }
      await updatePreferencesSection(feature, (section) => ({
        ...section,
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
      }));
    } finally {
      setIsEnabling(false);
    }
  }, [
    enableNotifications,
    feature,
    masterEnabled,
    promptOsPushPermission,
    refetch,
    updatePreferencesSection,
  ]);

  return { enableFeatureNotifications, isEnabling };
}
