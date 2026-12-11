import React, { useCallback, useMemo } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { INotification } from '@metamask/notification-services-controller/notification-services';

import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { NotificationsViewSelectorsIDs } from './NotificationsView.testIds';
import styles from './styles';
import Notifications from '../../UI/Notification/List';
import { sortNotifications } from '../../../util/notifications';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import { useTheme } from '../../../util/theme';
import { useBottomSafeAreaInset } from '../../hooks/useBottomSafeAreaInset';

import {
  Button,
  ButtonVariant,
  ButtonSize,
  IconName,
} from '@metamask/design-system-react-native';

import DisabledNotifications from './DisabledNotifications';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import {
  selectIsMetamaskNotificationsEnabled,
  getNotificationsList,
} from '../../../selectors/notifications';
import {
  useListNotifications,
  useMarkNotificationAsRead,
} from '../../../util/notifications/hooks/useNotifications';
import { useNotificationListPerformance } from '../../../util/notifications/hooks/useNotificationListPerformance';
import { NavigationProp, ParamListBase } from '@react-navigation/native';
import NotificationsService from '../../../util/notifications/services/NotificationService';
import { MetaMetricsEvents } from '../../../core/Analytics';
import Logger from '../../../util/Logger';
import { NotificationMenuViewSelectorsIDs } from './NotificationMenuView.testIds';

const STICKY_BUTTON_BOTTOM_ANDROID = 24;

const logNotificationFailure =
  (message: string) =>
  (error: unknown): void => {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      message,
    );
  };

export function useMarkAsReadCallback(props: {
  notifications: INotification[];
}) {
  const { notifications } = props;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { markNotificationAsRead, loading } = useMarkNotificationAsRead();

  const handleMarkAllAsRead = useCallback(() => {
    markNotificationAsRead(notifications).catch(
      logNotificationFailure('Failed to mark all notifications as read'),
    );
    NotificationsService.setBadgeCount(0).catch(
      logNotificationFailure('Failed to clear the notification badge'),
    );
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.NOTIFICATIONS_MARKED_ALL_AS_READ,
      ).build(),
    );
  }, [createEventBuilder, markNotificationAsRead, notifications, trackEvent]);

  return {
    handleMarkAllAsRead,
    loading,
  };
}

export function useNotificationFilters(props: {
  notifications: INotification[];
}) {
  const { notifications } = props;

  const allNotifications = useMemo(() => {
    // All unique notifications
    const uniqueIDs = new Set<string>();
    const uniqueNotifications = notifications.filter((n) => {
      if (!uniqueIDs.has(n.id)) {
        uniqueIDs.add(n.id);
        return true;
      }
      return false;
    });
    const sortedNotifications = sortNotifications(uniqueNotifications);
    return sortedNotifications;
  }, [notifications]);

  return { allNotifications };
}

const NotificationsView = ({
  navigation,
}: {
  navigation: NavigationProp<ParamListBase>;
}) => {
  const { colors } = useTheme();
  // The root SafeAreaView has no bottom edge, and on Android `useSafeAreaInsets`
  // can report 0 under edge-to-edge, so reserve the navigation bar explicitly.
  const bottomInset = useBottomSafeAreaInset();
  const stickyButtonStyle = useMemo(
    () => [
      styles.stickyButton,
      Platform.OS === 'android' && {
        bottom: STICKY_BUTTON_BOTTOM_ANDROID + bottomInset,
      },
    ],
    [bottomInset],
  );
  const { isLoading } = useListNotifications();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const isNotificationEnabled = useSelector(
    selectIsMetamaskNotificationsEnabled,
  );
  const notifications = useSelector(getNotificationsList);
  const { allNotifications } = useNotificationFilters({ notifications });

  useNotificationListPerformance({
    isLoading,
    notificationCount: allNotifications.length,
    enabled: isNotificationEnabled,
  });

  const { handleMarkAllAsRead, loading } = useMarkAsReadCallback({
    notifications,
  });

  const unreadCount = useMemo(
    () => allNotifications.filter((n) => !n.isRead).length,
    [allNotifications],
  );

  const handleClose = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.navigate(Routes.WALLET.HOME);
  }, [navigation]);

  const handleOpenSettings = useCallback(() => {
    navigation.navigate(Routes.SETTINGS.NOTIFICATIONS);
  }, [navigation]);

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.wrapper, { backgroundColor: colors.background.default }]}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={strings('app_settings.notifications_title')}
        titleProps={{ testID: NotificationMenuViewSelectorsIDs.TITLE }}
        onBack={handleClose}
        backButtonProps={{
          testID: NotificationMenuViewSelectorsIDs.CLOSE_BUTTON,
        }}
        endButtonIconProps={[
          {
            iconName: IconName.Setting,
            onPress: handleOpenSettings,
            testID: NotificationMenuViewSelectorsIDs.COG_WHEEL,
          },
        ]}
      />
      <View
        style={styles.wrapper}
        testID={NotificationsViewSelectorsIDs.NOTIFICATIONS_CONTAINER}
      >
        {isNotificationEnabled ? (
          <>
            <Notifications
              navigation={navigation}
              allNotifications={allNotifications}
              loading={isLoading}
            />
            {!isLoading && unreadCount > 0 && (
              <Button
                variant={ButtonVariant.Primary}
                onPress={handleMarkAllAsRead}
                size={ButtonSize.Lg}
                style={stickyButtonStyle}
                testID={NotificationsViewSelectorsIDs.MARK_ALL_AS_READ_BUTTON}
                isDisabled={loading}
              >
                {strings('notifications.mark_all_as_read')}
              </Button>
            )}
          </>
        ) : (
          <DisabledNotifications onEnableNotifications={handleOpenSettings} />
        )}
      </View>
    </SafeAreaView>
  );
};

export default NotificationsView;
