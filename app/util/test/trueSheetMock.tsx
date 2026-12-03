import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

interface TrueSheetMockProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export class TrueSheet extends React.Component<TrueSheetMockProps> {
  present = jest.fn(async () => undefined);

  dismiss = jest.fn(async () => undefined);

  render() {
    const { children, style } = this.props;
    return <View style={style}>{children}</View>;
  }
}

export const TrueSheetProvider = ({
  children,
}: {
  children?: React.ReactNode;
}) => <>{children}</>;
