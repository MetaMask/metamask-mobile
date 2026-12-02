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
import { usePayWithTokens } from '../../QuickBuy/hooks/usePayWithTokens';
import { TokenPickerList } from '../../PayWith/TokenPickerList';
import { collectiblesTestIds } from '../Collectibles.testIds';

// TODO: remove once multi-token support is added
const SOLANA_MAINNET_CHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const isUsdcSolana = (token: BridgeToken) =>
  token.symbol === 'USDC' && token.chainId === SOLANA_MAINNET_CHAIN_ID;

interface Props {
  selectedToken: BridgeToken | null;
  onSelect: (token: BridgeToken) => void;
  onClose: () => void;
}

export function PayWithSheet({ selectedToken, onSelect, onClose }: Props) {
  const tw = useTailwind();
  const sheetRef = useRef<BottomSheetRef>(null);
  const { options } = usePayWithTokens();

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
        <GestureHandlerRootView style={tw.style('flex-1')}>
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
              tokens={options}
              selectedToken={selectedToken}
              onSelect={handleSelect}
              filter={isUsdcSolana}
            />
          </BottomSheet>
        </GestureHandlerRootView>
      </ModalSafeAreaProvider>
    </Modal>
  );
}
