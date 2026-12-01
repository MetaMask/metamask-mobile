import {
  BottomSheet,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import React, { useCallback, useEffect, useRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSelector } from 'react-redux';
import BottomSheetHeaderGlass from '../../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import ModalSafeAreaProvider from '../../../../../../component-library/components-temp/ModalSafeAreaProvider';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';

export interface EventInfoSheetProps {
  isVisible: boolean;
  title: string;
  closeAccessibilityLabel: string;
  sheetTestID: string;
  closeButtonTestID: string;
  onClose: () => void;
  children: React.ReactNode;
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  modalHost: {
    height: 0,
    position: 'absolute',
    width: 0,
  },
});

/**
 * The shell of the Event screen's explanation sheets (the rules, how an
 * Up/Down window settles): a modal bottom sheet with a glass header and a
 * close button. Each sheet brings its own content.
 */
export const EventInfoSheet = ({
  isVisible,
  title,
  closeAccessibilityLabel,
  sheetTestID,
  closeButtonTestID,
  onClose,
  children,
}: EventInfoSheetProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const sheetRef = useRef<BottomSheetRef>(null);

  useEffect(() => {
    if (isVisible) {
      sheetRef.current?.onOpenBottomSheet();
    }
  }, [isVisible]);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  if (!isVisible) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={styles.modalHost}>
      <Modal
        visible
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={handleClose}
      >
        <ModalSafeAreaProvider>
          <GestureHandlerRootView style={styles.gestureRoot}>
            <BottomSheet ref={sheetRef} onClose={onClose} testID={sheetTestID}>
              <BottomSheetHeaderGlass
                isGlass={isGlassHeader}
                onClose={handleClose}
                closeButtonProps={{
                  testID: closeButtonTestID,
                  accessibilityLabel: closeAccessibilityLabel,
                }}
              >
                {title}
              </BottomSheetHeaderGlass>
              {children}
            </BottomSheet>
          </GestureHandlerRootView>
        </ModalSafeAreaProvider>
      </Modal>
    </View>
  );
};
