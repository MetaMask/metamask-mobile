import React from 'react';
import { Modal, Pressable } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BottomSheet,
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import ModalSafeAreaProvider from '../../../component-library/components-temp/ModalSafeAreaProvider';
import { useBoolean } from '../../hooks/useBoolean';
import { View } from '../primitives/View';

interface Props {
  children: string;
  content: React.ReactNode;
  title?: string;
  ctaLabel?: string;
  variant?: TextVariant;
}

export function InlineInfo({
  children,
  content,
  title,
  ctaLabel,
  variant = TextVariant.BodyMd,
}: Props) {
  const { style } = useTailwind();
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const { value: isOpen, setTrue: open, setFalse: close } = useBoolean();

  const closeSheet = () => sheetRef.current?.onCloseBottomSheet();

  return (
    <>
      <Pressable onPress={open} accessibilityRole="button">
        <Text
          variant={variant}
          style={{
            textDecorationLine: 'underline',
            textDecorationStyle: 'dotted',
          }}
        >
          {children}
        </Text>
      </Pressable>

      {isOpen && (
        <Modal transparent statusBarTranslucent onRequestClose={closeSheet}>
          <ModalSafeAreaProvider>
            <GestureHandlerRootView style={style('flex-1')}>
              <BottomSheet
                ref={sheetRef}
                goBack={close}
                keyboardAvoidingViewEnabled={false}
              >
                {title && (
                  <BottomSheetHeader onClose={closeSheet}>
                    {title}
                  </BottomSheetHeader>
                )}
                {content}
                {ctaLabel && (
                  <View className="px-4 pb-4">
                    <Button
                      variant={ButtonVariant.Primary}
                      size={ButtonSize.Lg}
                      isFullWidth
                      onPress={closeSheet}
                    >
                      {ctaLabel}
                    </Button>
                  </View>
                )}
              </BottomSheet>
            </GestureHandlerRootView>
          </ModalSafeAreaProvider>
        </Modal>
      )}
    </>
  );
}
