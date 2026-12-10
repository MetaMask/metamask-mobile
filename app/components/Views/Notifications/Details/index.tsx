import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  INotification,
  isNotificationsFeatureEnabled,
} from '../../../../util/notifications';
import { NavigationProp, ParamListBase } from '@react-navigation/native';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import { useBottomSafeAreaInset } from '../../../hooks/useBottomSafeAreaInset';
import { useMarkNotificationAsRead } from '../../../../util/notifications/hooks/useNotifications';
import {
  hasNotificationComponents,
  isValidNotificationComponent,
  NotificationComponentState,
} from '../../../../util/notifications/notification-states';
import useStyles from './useStyles';
import ModalField from './Fields';
import ModalHeader from './Headers';
import ModalFooter from './Footers';
import { toLocaleDate } from '../../../../util/date';
import { NotificationDetailsViewSelectorsIDs } from './NotificationDetailsView.testIds';
import { NotificationModalDetails } from '../../../../util/notifications/notification-states/types/NotificationModalDetails';

const CTA_BOTTOM_SPACING_IOS = 40;
const CTA_BOTTOM_SPACING_ANDROID = 24;

interface NotificationDetailsContainerProps {
  navigation: NavigationProp<ParamListBase>;
  route: {
    params: {
      notification?: INotification;
    };
  };
}

interface NotificationDetailsProps {
  navigation: NavigationProp<ParamListBase>;
  notification: INotification;
  state: NotificationModalDetails;
}

const NotificationsDetails = ({
  navigation,
  notification,
  state,
}: NotificationDetailsProps) => {
  const { markNotificationAsRead } = useMarkNotificationAsRead();
  const [isCollapsed, setIsCollapsed] = useState<boolean>(true);
  const { styles } = useStyles();

  // Effect - Mark As Read, on open
  useEffect(() => {
    if (!notification.isRead) {
      markNotificationAsRead([
        {
          id: notification.id,
          type: notification.type,
          isRead: notification.isRead,
        },
      ]);
    }
  }, [notification, markNotificationAsRead]);

  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const handleBack = useCallback(() => navigation.goBack(), [navigation]);
  const createdAtLabel = toLocaleDate(state.createdAt);

  useEffect(() => {
    navigation.setOptions({
      headerShown: false,
    });
  });

  // Matches the "Mark all as read" button on the Notifications list. The root
  // SafeAreaView has no bottom edge, and on Android `useSafeAreaInsets` can
  // report 0 under edge-to-edge, so reserve the navigation bar explicitly.
  const bottomInset = useBottomSafeAreaInset();
  const scrollContentStyle = useMemo(
    () => [
      styles.scrollContent,
      {
        paddingBottom:
          Platform.OS === 'android'
            ? CTA_BOTTOM_SPACING_ANDROID + bottomInset
            : CTA_BOTTOM_SPACING_IOS,
      },
    ],
    [styles.scrollContent, bottomInset],
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={styles.modalContainer}
      testID="notification-details"
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        // HeaderStandard renders nothing when the title is empty, so fall back
        // to the date to keep it visible.
        title={state.title || createdAtLabel}
        titleProps={{ testID: NotificationDetailsViewSelectorsIDs.TITLE }}
        subtitle={state.title ? createdAtLabel : undefined}
        onBack={handleBack}
        backButtonProps={{
          testID: NotificationDetailsViewSelectorsIDs.BACK_BUTTON,
        }}
      />

      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={scrollContentStyle}
      >
        <View>
          {/* Modal Headers */}
          {state.header && <ModalHeader modalHeader={state.header} />}

          {/* Modal Fields */}
          {state.fields.map((field, idx) => (
            <ModalField
              key={idx}
              modalField={field}
              isCollapsed={isCollapsed}
              setIsCollapsed={setIsCollapsed}
              notification={notification}
            />
          ))}
        </View>

        {/* Modal Footers */}
        {state.footer && (
          <View style={styles.footerContainer}>
            <ModalFooter
              modalFooter={state.footer}
              notification={notification}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const NotificationDetailsContainer = ({
  navigation,
  route,
}: NotificationDetailsContainerProps) => {
  if (!isNotificationsFeatureEnabled()) {
    return null;
  }

  const { notification } = route.params;
  const state =
    notification &&
    isValidNotificationComponent(notification) &&
    hasNotificationComponents(notification.type)
      ? NotificationComponentState[notification.type]?.createModalDetails?.(
          notification,
        )
      : undefined;

  if (!notification || !state) {
    return null;
  }

  return (
    <NotificationsDetails
      navigation={navigation}
      notification={notification}
      state={state}
    />
  );
};

export default NotificationDetailsContainer;
