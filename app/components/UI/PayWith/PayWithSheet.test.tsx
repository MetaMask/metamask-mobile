import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import type { BridgeToken } from '#app/components/UI/Bridge/types';
import type { SheetRef } from '#app/components/UI/Collectibles/components/Sheet';
import { strings } from '../../../../locales/i18n';
import { PayWithSheet } from './PayWithSheet';

const mockToken: BridgeToken = {
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xusdc',
  chainId: '0x1',
  decimals: 6,
  balance: '100',
  tokenFiatAmount: 100,
};

jest.mock('#app/components/UI/Collectibles/components/Sheet', () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('#app/components/UI/PayWith/TokenPickerList', () => ({
  TokenPickerList: ({ onSelect }: { onSelect: (t: BridgeToken) => void }) => {
    const { TouchableOpacity, Text } = jest.requireActual('react-native');
    return (
      <TouchableOpacity testID="pick-token" onPress={() => onSelect(mockToken)}>
        <Text>USDC</Text>
      </TouchableOpacity>
    );
  },
}));

const createRef = () => ({
  current: { present: jest.fn(), dismiss: jest.fn() } as SheetRef,
});

describe('PayWithSheet', () => {
  it('renders the sheet title', () => {
    render(
      <PayWithSheet
        ref={createRef()}
        tokens={[mockToken]}
        selectedToken={null}
        onSelect={jest.fn()}
      />,
    );

    expect(
      screen.getByText(strings('collectibles.buy_sheet.pay_with')),
    ).toBeOnTheScreen();
  });

  it('calls onSelect and dismisses the sheet when a token is chosen', () => {
    const ref = createRef();
    const onSelect = jest.fn();

    render(
      <PayWithSheet
        ref={ref}
        tokens={[mockToken]}
        selectedToken={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId('pick-token'));

    expect(onSelect).toHaveBeenCalledWith(mockToken);
    expect(ref.current.dismiss).toHaveBeenCalled();
  });
});
