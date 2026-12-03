import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

export interface TrueSheetHandle {
  present: () => Promise<void>;
  dismiss: () => Promise<void>;
}

interface TrueSheetMockProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  initialDetentIndex?: number;
  onDidPresent?: () => void;
  onDidDismiss?: () => void;
}

// Fires the native presentation lifecycle events, because consumers such as
// the design system BottomSheet only run their open/close callbacks from
// onDidPresent/onDidDismiss.
export const TrueSheet = React.forwardRef<TrueSheetHandle, TrueSheetMockProps>(
  (
    {
      children,
      style,
      testID,
      initialDetentIndex = -1,
      onDidPresent,
      onDidDismiss,
    },
    ref,
  ) => {
    const onDidPresentRef = React.useRef(onDidPresent);

    React.useEffect(() => {
      onDidPresentRef.current = onDidPresent;
    });

    React.useEffect(() => {
      if (initialDetentIndex >= 0) {
        onDidPresentRef.current?.();
      }
    }, [initialDetentIndex]);

    React.useImperativeHandle(ref, () => ({
      present: async (): Promise<void> => {
        onDidPresent?.();
        await Promise.resolve();
      },
      dismiss: async (): Promise<void> => {
        onDidDismiss?.();
        await Promise.resolve();
      },
    }));

    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  },
);

export const TrueSheetProvider = ({
  children,
}: {
  children?: React.ReactNode;
}): React.JSX.Element => <>{children}</>;
