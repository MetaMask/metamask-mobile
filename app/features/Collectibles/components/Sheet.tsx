import React, { useImperativeHandle, useRef, type Ref } from 'react';
import {
  TrueSheet,
  type TrueSheetProps,
} from '@lodev09/react-native-true-sheet';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

export interface SheetRef {
  present: () => void;
  dismiss: (onDismissed?: () => void) => void;
}

interface Props {
  ref?: Ref<SheetRef>;
  children: React.ReactNode;
  className?: string;
  detents?: TrueSheetProps['detents'];
  onDismiss?: () => void;
  testID?: string;
}

export function Sheet({
  ref,
  children,
  className,
  detents = ['auto'],
  onDismiss,
  testID,
}: Props) {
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
      detents={detents}
      cornerRadius={24}
      onDidDismiss={onDismiss}
      testID={testID}
      style={style('pb-4 pt-2', className)}
    >
      {children}
    </TrueSheet>
  );
}
