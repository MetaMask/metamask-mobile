import {
  BottomSheet,
  Box,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import React, { useCallback, useEffect, useRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSelector } from 'react-redux';
import BottomSheetHeaderGlass from '../../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import ModalSafeAreaProvider from '../../../../../../component-library/components-temp/ModalSafeAreaProvider';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictCryptoUpDownWindow } from '../../../types';
import { WindowSettlementSheetTestIds } from './WindowSettlementSheet.testIds';

export interface WindowSettlementSheetProps {
  isVisible: boolean;
  /** What the window settles on: the coin, the index and the average length. */
  window: Pick<
    PredictCryptoUpDownWindow,
    'coin' | 'indexName' | 'averagingSeconds'
  >;
  onClose: () => void;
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
 * "How this market settles": an Up/Down window settles on an average of the
 * index price, not on the price at the close. Opened from the (i) button
 * beside the window's end time, as on the Polymarket Up/Down page.
 */
const WindowSettlementSheet = ({
  isVisible,
  window: windowInfo,
  onClose,
}: WindowSettlementSheetProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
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
            <BottomSheet
              ref={sheetRef}
              onClose={onClose}
              testID={WindowSettlementSheetTestIds.SHEET}
            >
              <BottomSheetHeaderGlass
                isGlass={isGlassHeader}
                onClose={handleClose}
                closeButtonProps={{
                  testID: WindowSettlementSheetTestIds.CLOSE_BUTTON,
                  accessibilityLabel: strings(
                    'predict_next.up_down.settlement_close_accessibility_label',
                  ),
                }}
              >
                {strings('predict_next.up_down.settlement_title')}
              </BottomSheetHeaderGlass>
              <Box twClassName="gap-3 px-4 pb-8">
                <Text
                  testID={WindowSettlementSheetTestIds.DESCRIPTION}
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                >
                  {strings('predict_next.up_down.settlement_description', {
                    coin: windowInfo.coin,
                    index: windowInfo.indexName,
                    seconds: windowInfo.averagingSeconds,
                  })}
                </Text>
                <Text
                  testID={WindowSettlementSheetTestIds.DISCLAIMER}
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {strings('predict_next.up_down.settlement_disclaimer')}
                </Text>
              </Box>
            </BottomSheet>
          </GestureHandlerRootView>
        </ModalSafeAreaProvider>
      </Modal>
    </View>
  );
};

export default WindowSettlementSheet;
