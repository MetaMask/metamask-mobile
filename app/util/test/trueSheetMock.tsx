import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

interface TrueSheetMockProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  initialDetentIndex?: number;
  onDidPresent?: () => void;
  onDidDismiss?: () => void;
}

// Fires the native presentation lifecycle events synchronously, because
// consumers such as the design system BottomSheet only run their open/close
// callbacks from onDidPresent/onDidDismiss.
export class TrueSheet extends React.Component<TrueSheetMockProps> {
  present = jest.fn(async () => {
    this.props.onDidPresent?.();
  });

  dismiss = jest.fn(async () => {
    this.props.onDidDismiss?.();
  });

  componentDidMount() {
    const { initialDetentIndex = -1, onDidPresent } = this.props;
    if (initialDetentIndex >= 0) {
      onDidPresent?.();
    }
  }

  render() {
    const { children, style, testID } = this.props;
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }
}

export const TrueSheetProvider = ({
  children,
}: {
  children?: React.ReactNode;
}) => <>{children}</>;
