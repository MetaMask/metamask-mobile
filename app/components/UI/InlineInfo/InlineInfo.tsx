import React, { useRef } from 'react';
import { Pressable } from 'react-native';
import {
  BottomSheetHeader,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  Sheet,
  type SheetRef,
} from '../../../component-library/components-temp/Sheet/Sheet';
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

  const present = () => sheetRef.current?.present();

  const dismiss = () => sheetRef.current?.dismiss();

  return (
    <>
      <Pressable onPress={present} accessibilityRole="button">
        <Text
          variant={variant}
          className="border-b border-dotted border-default"
        >
          {children}
        </Text>
      </Pressable>

      <Sheet ref={sheetRef}>
        {title && (
          <BottomSheetHeader onClose={dismiss}>{title}</BottomSheetHeader>
        )}
        <View className="gap-4 px-4 pb-4">
          {content}
          {ctaLabel && (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={dismiss}
            >
              {ctaLabel}
            </Button>
          )}
        </View>
      </Sheet>
    </>
  );
}
