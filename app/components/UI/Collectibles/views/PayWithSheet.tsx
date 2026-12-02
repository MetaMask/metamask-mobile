import React, { useRef } from 'react';
import { Modal } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BottomSheet,
  BottomSheetHeader,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import ModalSafeAreaProvider from '../../../../component-library/components-temp/ModalSafeAreaProvider';
import { strings } from '../../../../../locales/i18n';
import type { BridgeToken } from '../../Bridge/types';
import { TokenPickerList } from '../../PayWith/TokenPickerList';
import { collectiblesTestIds } from '../Collectibles.testIds';

// TODO: remove once multi-token support is added
// Non-EVM BridgeToken.address holds the full CAIP-19 asset ID
const ALLOWED_PAY_METHODS = [
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
];

interface Props {
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
  onClose: () => void;
}

export function PayWithSheet({ selectedToken, onSelect, onClose }: Props) {
  const { style } = useTailwind();
  const sheetRef = useRef<BottomSheetRef>(null);

  const close = () => sheetRef.current?.onCloseBottomSheet();

  const handleSelect = (token: BridgeToken) => {
    onSelect(token);
    close();
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={close}
    >
      <ModalSafeAreaProvider>
        <GestureHandlerRootView style={style('flex-1')}>
          <BottomSheet
            ref={sheetRef}
            goBack={onClose}
            keyboardAvoidingViewEnabled={false}
            testID={collectiblesTestIds.payWithSheet}
          >
            <BottomSheetHeader
              onClose={close}
              closeButtonProps={{
                testID: collectiblesTestIds.payWithSheetClose,
              }}
            >
              {strings('collectibles.buy_sheet.pay_with')}
            </BottomSheetHeader>
            <TokenPickerList
              selectedToken={selectedToken}
              onSelect={handleSelect}
              allowedMethods={ALLOWED_PAY_METHODS}
            />
          </BottomSheet>
        </GestureHandlerRootView>
      </ModalSafeAreaProvider>
    </Modal>
  );
}
