import React, { useImperativeHandle, useRef, type Ref } from 'react';
import {
  TrueSheet,
  type SheetDetent,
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
  onDismiss?: () => void;
  testID?: string;
  detents?: SheetDetent[];
  scrollableRef?: TrueSheetProps['scrollableRef'];
}

export function Sheet({
  ref,
  children,
  onDismiss,
  testID,
  detents = ['auto', 1],
  scrollableRef,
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
      scrollableRef={scrollableRef}
      cornerRadius={24}
      backgroundStyle={style('bg-elevated1')}
      onDidDismiss={onDismiss}
      testID={testID}
      style={style(scrollableRef ? 'flex-1 pb-4 pt-2' : 'pb-4 pt-2')}
    >
      {children}
    </TrueSheet>
  );
}
