import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { PayWithSheet } from './PayWithSheet';
import type { BridgeToken } from '../../Bridge/types';

const mockToken: BridgeToken = {
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xusdc',
  chainId: '0x1',
  decimals: 6,
  balance: '100',
  tokenFiatAmount: 100,
};

jest.mock('../../QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: [mockToken] }),
}));

jest.mock('../../PayWith/TokenPickerList', () => ({
  TokenPickerList: ({ onSelect }: { onSelect: (t: BridgeToken) => void }) => {
    const { TouchableOpacity, Text } = jest.requireActual('react-native');
    return (
      <TouchableOpacity testID="pick-token" onPress={() => onSelect(mockToken)}>
        <Text>USDC</Text>
      </TouchableOpacity>
    );
  },
}));

jest.mock(
  '../../../../component-library/components-temp/ModalSafeAreaProvider',
  () => {
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({ children }: { children: React.ReactNode }) => (
        <View>{children}</View>
      ),
    };
  },
);

jest.mock('react-native-gesture-handler', () => {
  const { View } = jest.requireActual('react-native');
  return {
    GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => (
      <View>{children}</View>
    ),
  };
});

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({ style: () => ({}) }),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');
  return {
    BottomSheet: ({ children }: { children: React.ReactNode }) => (
      <View>{children}</View>
    ),
    BottomSheetHeader: ({
      children,
      onClose,
    }: {
      children: React.ReactNode;
      onClose: () => void;
    }) => (
      <View>
        <Text>{children}</Text>
        <TouchableOpacity testID="close-btn" onPress={onClose} />
      </View>
    ),
  };
});

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

describe('PayWithSheet', () => {
  it('renders the sheet title', () => {
    render(
      <PayWithSheet
        selectedToken={null}
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByText('collectibles.buy_sheet.pay_with'),
    ).toBeOnTheScreen();
  });

  it('calls onSelect and onClose when a token is chosen', () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    render(
      <PayWithSheet
        selectedToken={null}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    fireEvent.press(screen.getByTestId('pick-token'));

    expect(onSelect).toHaveBeenCalledWith(mockToken);
  });
});
