import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from 'react-native';
import {
  BottomSheet,
  BottomSheetFooter,
  BottomSheetRef,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIcon,
  ButtonSize,
  ButtonsAlignment,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import type { SendAlert } from '../../../hooks/send/alerts/types';
import { SendAlertModalProps } from './send-alert-modal.types';
import CapsuleGlass from '../../../../../../component-library/components-temp/CapsuleGlass';

function PageNavigation({
  alerts,
  selectedIndex,
  onBack,
  onForward,
}: {
  alerts: SendAlert[];
  selectedIndex: number;
  onBack: () => void;
  onForward: () => void;
}) {
  if (alerts.length <= 1) {
    return null;
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      className="w-full px-4 pb-2"
    >
      <Box className="w-10 items-start justify-center">
        {selectedIndex > 0 ? (
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              accessibilityLabel={strings('send.alert_navigation_previous')}
              iconName={IconName.ArrowLeft}
              onPress={onBack}
              testID="send-alert-modal-nav-back"
            />
          </CapsuleGlass>
        ) : (
          <Box className="w-10" />
        )}
      </Box>
      <Box className="w-10 items-end justify-center">
        {selectedIndex < alerts.length - 1 ? (
          <ButtonIcon
            accessibilityLabel={strings('send.alert_navigation_next')}
            iconName={IconName.ArrowRight}
            onPress={onForward}
            testID="send-alert-modal-nav-forward"
          />
        ) : (
          <Box className="w-10" />
        )}
      </Box>
    </Box>
  );
}

export const SendAlertModal = ({
  isOpen,
  alerts,
  onAcknowledge,
  onClose,
}: SendAlertModalProps) => {
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const alertKeys = alerts.map((a) => a.key).join('|');

  useEffect(() => {
    setCurrentIndex(0);
  }, [isOpen, alertKeys]);

  const safeIndex = Math.min(currentIndex, Math.max(alerts.length - 1, 0));
  const currentAlert = alerts[safeIndex];

  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => Math.min(prev + 1, alerts.length - 1));
  }, [alerts.length]);

  const isOnLastAlert = safeIndex >= Math.max(alerts.length - 1, 0);

  const handleAcknowledgeStep = useCallback(() => {
    if (isOnLastAlert) {
      onAcknowledge();
      return;
    }
    goToNext();
  }, [goToNext, isOnLastAlert, onAcknowledge]);

  if (!isOpen) {
    return null;
  }

  if (!currentAlert) {
    return null;
  }

  const acknowledgeLabel =
    currentAlert.acknowledgeButtonLabel ?? strings('send.i_understand');

  return (
    <Modal visible transparent animationType="none">
      <BottomSheet ref={bottomSheetRef} onClose={onClose}>
        <PageNavigation
          alerts={alerts}
          selectedIndex={safeIndex}
          onBack={goToPrevious}
          onForward={goToNext}
        />
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Center}
          gap={3}
          className="px-4 py-2"
        >
          <Icon
            name={IconName.Danger}
            size={IconSize.Xl}
            color={IconColor.WarningDefault}
          />
          <Text variant={TextVariant.HeadingMd}>{currentAlert.title}</Text>
          <Box className="w-full max-w-full">
            {typeof currentAlert.message === 'string' ? (
              <Text
                variant={TextVariant.BodyMd}
                className="break-words text-center"
              >
                {currentAlert.message}
              </Text>
            ) : (
              currentAlert.message
            )}
          </Box>
        </Box>
        <BottomSheetFooter
          buttonsAlignment={ButtonsAlignment.Horizontal}
          secondaryButtonProps={{
            children: strings('send.cancel'),
            size: ButtonSize.Lg,
            onPress: onClose,
            testID: 'send-alert-modal-cancel-button',
          }}
          primaryButtonProps={{
            children: acknowledgeLabel,
            size: ButtonSize.Lg,
            onPress: handleAcknowledgeStep,
            testID: 'send-alert-modal-acknowledge-button',
          }}
        />
      </BottomSheet>
    </Modal>
  );
};
