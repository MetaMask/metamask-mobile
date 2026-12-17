import { useCallback } from 'react';

import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import Routes from '../../../../constants/navigation/Routes';
import { RootState } from '../../../../reducers';
import { useNotificationsToggle } from '../../../../util/notifications/hooks/useSwitchNotifications';
import { useOptimisticToggleValue } from './hooks/useOptimisticToggleValue';
import { usePromptOsPushPermission } from '../../../../util/notifications/hooks/usePromptOsPushPermission';

export function useMainNotificationToggle() {
  const { data: notificationsEnabled, switchNotifications } =
    useNotificationsToggle();
  const promptOsPushPermission = usePromptOsPushPermission();
  const remoteValue = notificationsEnabled ?? false;
  const navigation = useNavigation<AppNavigationProp>();
  const basicFunctionalityEnabled = useSelector(
    (state: RootState) => state.settings.basicFunctionalityEnabled,
  );

  const onToggleBlocked = useCallback(() => {
    // Navigate to basic functionality if content is not set.
    if (!basicFunctionalityEnabled) {
      navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.BASIC_FUNCTIONALITY,
        params: {
          caller: Routes.SETTINGS.NOTIFICATIONS,
        },
      });
    }
  }, [basicFunctionalityEnabled, navigation]);

  const persistNotificationsToggle = useCallback(
    async (nextValue: boolean) => {
      const didSucceed = await switchNotifications(nextValue);
      if (!didSucceed) {
        // useOptimisticToggleValue rolls back only when persistence rejects.
        throw new Error('Failed to save the notifications toggle');
      }
      if (nextValue) {
        void promptOsPushPermission().catch(() => undefined);
      }
    },
    [promptOsPushPermission, switchNotifications],
  );

  const {
    value,
    onValueChange: onToggle,
    pendingWrites,
  } = useOptimisticToggleValue({
    remoteValue,
    onPersist: persistNotificationsToggle,
    isToggleEnabled: () => basicFunctionalityEnabled,
    onToggleBlocked,
  });

  return { onToggle, value, isUpdating: pendingWrites > 0 };
}
