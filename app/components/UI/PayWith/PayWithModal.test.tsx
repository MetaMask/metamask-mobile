import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import type { SheetRef } from '#app/components/UI/Collectibles/components/Sheet';
import { PayWithModal } from './PayWithModal';
import type { PayWithOption } from './TokenPickerList';

const mockToken = {
  id: 'usdc',
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xusdc',
  chainId: '0x1',
  decimals: 6,
  balance: '100',
  tokenFiatAmount: 100,
} satisfies PayWithOption;

jest.mock('#app/components/UI/Collectibles/components/Sheet', () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('#app/components/UI/PayWith/TokenPickerList', () => ({
  TokenPickerList: ({ onSelect }: { onSelect: (id: string) => void }) => {
    const { TouchableOpacity, Text } = jest.requireActual('react-native');
    return (
      <TouchableOpacity
        testID="pick-token"
        onPress={() => onSelect(mockToken.id)}
      >
        <Text>USDC</Text>
      </TouchableOpacity>
    );
  },
}));

const createRef = () => ({
  current: { present: jest.fn(), dismiss: jest.fn() } as SheetRef,
});

describe('PayWithModal', () => {
  it('renders the sheet title', () => {
    render(
      <PayWithModal
        ref={createRef()}
        title="Select a payment token"
        options={[mockToken]}
        selectedOptionId={null}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByText('Select a payment token')).toBeOnTheScreen();
  });

  it('calls onSelect and dismisses the sheet when a token is chosen', () => {
    const ref = createRef();
    const onSelect = jest.fn();

    render(
      <PayWithModal
        ref={ref}
        title="Select a payment token"
        options={[mockToken]}
        selectedOptionId={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId('pick-token'));

    expect(onSelect).toHaveBeenCalledWith(mockToken.id);
    expect(ref.current.dismiss).toHaveBeenCalled();
  });
});
