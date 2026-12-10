import React, { useImperativeHandle, useRef, type Ref } from 'react';
import { Modal } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BottomSheet,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import ModalSafeAreaProvider from '../../../../component-library/components-temp/ModalSafeAreaProvider';
import { useBoolean } from '../../../hooks/useBoolean';

export interface SheetRef {
  present: () => void;
  dismiss: () => void;
}

interface Props {
  ref?: Ref<SheetRef>;
  children: React.ReactNode;
  onDismiss?: () => void;
  testID?: string;
}

export function Sheet({ ref, children, onDismiss, testID }: Props) {
  const { style } = useTailwind();
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const { value: isOpen, setTrue: present, setFalse: close } = useBoolean();
  const dismiss = () => bottomSheetRef.current?.onCloseBottomSheet();

  const handleClose = () => {
    close();
    onDismiss?.();
  };

  useImperativeHandle(ref, () => ({ present, dismiss }));

  if (!isOpen) return null;

  return (
    <Modal transparent statusBarTranslucent onRequestClose={dismiss}>
      <ModalSafeAreaProvider>
        <GestureHandlerRootView style={style('flex-1')}>
          <BottomSheet
            ref={bottomSheetRef}
            goBack={handleClose}
            keyboardAvoidingViewEnabled={false}
            testID={testID}
          >
            {children}
          </BottomSheet>
        </GestureHandlerRootView>
      </ModalSafeAreaProvider>
    </Modal>
  );
}
