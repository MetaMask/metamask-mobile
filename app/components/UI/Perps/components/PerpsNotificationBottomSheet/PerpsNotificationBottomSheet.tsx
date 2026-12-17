import React, { useRef, useCallback } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  toast,
  ToastSeverity,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../hooks/useStyles';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import { strings } from '../../../../../../locales/i18n';
import createStyles from './PerpsNotificationBottomSheet.styles';
import { useEnableFeatureNotifications } from '../../../../Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications';

interface PerpsNotificationBottomSheetProps {
  isVisible: boolean;
  onClose: () => void;
  testID?: string;
}

const PerpsNotificationBottomSheet: React.FC<
  PerpsNotificationBottomSheetProps
> = ({ isVisible, onClose, testID }) => {
  const { styles } = useStyles(createStyles, {});
  const bottomSheetRef = useRef<BottomSheetRef>(null);

  const { enableFeatureNotifications, isEnabling } =
    useEnableFeatureNotifications('perps');

  const handleTurnOnNotifications = useCallback(async () => {
    DevLogger.log(
      'PerpsNotificationBottomSheet: Turning on perps notifications',
    );

    try {
      await enableFeatureNotifications();
      DevLogger.log(
        'PerpsNotificationBottomSheet: Successfully enabled perps notifications',
      );
      bottomSheetRef.current?.onCloseBottomSheet();
    } catch (error) {
      DevLogger.log(
        'PerpsNotificationBottomSheet: Error enabling perps notifications',
        error,
      );
      toast({
        severity: ToastSeverity.Danger,
        title: strings('notifications.feature_gate.error'),
        showCloseButton: false,
      });
    }
  }, [enableFeatureNotifications]);

  if (!isVisible) return null;

  return (
    <BottomSheet ref={bottomSheetRef} onClose={onClose} testID={testID}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text variant={TextVariant.HeadingMd} style={styles.title}>
            {strings('perps.tooltips.notifications.title')}
          </Text>
        </View>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          style={styles.description}
        >
          {strings('perps.tooltips.notifications.description')}
        </Text>

        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleTurnOnNotifications}
          testID={`${testID}-turn-on-button`}
          style={styles.turnOnButton}
          isLoading={isEnabling}
          isDisabled={isEnabling}
        >
          {strings('perps.tooltips.notifications.turn_on_button')}
        </Button>
      </View>
    </BottomSheet>
  );
};

export default PerpsNotificationBottomSheet;
