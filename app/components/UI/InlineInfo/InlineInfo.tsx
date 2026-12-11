import React, { useRef } from 'react';
import { Pressable } from 'react-native';
import {
  BottomSheetFooter,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../component-library/components-temp/BottomSheetHeaderGlass';
import { Sheet, type SheetRef } from '../Collectibles/components/Sheet';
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
  const sheetRef = useRef<SheetRef>(null);
  const openSheet = () => sheetRef.current?.present();
  const closeSheet = () => sheetRef.current?.dismiss();

  return (
    <>
      <Pressable onPress={openSheet} accessibilityRole="button">
        <Text
          variant={variant}
          className="border-b border-dotted border-default"
        >
          {children}
        </Text>
      </Pressable>

      <Sheet ref={sheetRef}>
        {title && (
          <BottomSheetHeaderGlass onClose={closeSheet}>
            {title}
          </BottomSheetHeaderGlass>
        )}

        <View className="mb-4 px-4">{content}</View>

        {ctaLabel && (
          <BottomSheetFooter
            primaryButtonProps={{
              children: ctaLabel,
              onPress: closeSheet,
            }}
          />
        )}
      </Sheet>
    </>
  );
}
