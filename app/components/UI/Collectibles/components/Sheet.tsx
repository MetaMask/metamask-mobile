import React, { useImperativeHandle, useRef, type Ref } from 'react';
import { View } from 'react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

export interface SheetRef {
  present: () => void;
  dismiss: (onDismissed?: () => void) => void;
}

interface Props {
  ref?: Ref<SheetRef>;
  name?: string;
  children: React.ReactNode;
  onDismiss?: () => void;
  testID?: string;
}

export function Sheet({ ref, name, children, onDismiss, testID }: Props) {
  const { style } = useTailwind();
  const sheetRef = useRef<TrueSheet>(null);

  useImperativeHandle(
    ref,
    () => ({
      present: () => {
        void sheetRef.current?.present();
      },
      dismiss: (onDismissed) => {
        void Promise.resolve(sheetRef.current?.dismiss()).then(onDismissed);
      },
    }),
    [],
  );

  return (
    <TrueSheet
      ref={sheetRef}
      name={name}
      detents={['auto', 1]}
      cornerRadius={24}
      backgroundStyle={style('bg-elevated1')}
      onDidDismiss={onDismiss}
    >
      <View testID={testID} style={style('pb-4 pt-2')}>
        {children}
      </View>
    </TrueSheet>
  );
}
