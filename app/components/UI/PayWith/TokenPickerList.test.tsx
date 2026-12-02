import React from 'react';
import { TouchableOpacity, Text } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { TokenPickerList } from './TokenPickerList';
import type { BridgeToken } from '../Bridge/types';

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  return { ScrollView: RN.ScrollView };
});

jest.mock('@metamask/design-system-react-native', () => {
  const React = jest.requireActual('react');
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    AvatarTokenSize: { Md: 'Md' },
    ContentVariant: { TwoLines: 'TwoLines' },
    ListItemSelect: ({
      title,
      isSelected,
      onPress,
    }: {
      title: string;
      isSelected: boolean;
      onPress: () => void;
    }) =>
      React.createElement(
        TouchableOpacity,
        {
          onPress,
          accessibilityState: { selected: isSelected },
          testID: `row-${title}`,
        },
        React.createElement(Text, null, title),
      ),
  };
});

jest.mock('../QuickBuy/components/QuickBuyTokenIcon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatCurrency: (v: number) => `$${v}`,
    formatToken: (v: number, s: string) => `${v} ${s}`,
  }),
}));

const makeToken = (symbol: string): BridgeToken => ({
  symbol,
  name: `${symbol} Token`,
  address: `0x${symbol}`,
  chainId: '0x1',
  decimals: 18,
  balance: '10',
  tokenFiatAmount: 100,
});

const USDC = makeToken('USDC');
const ETH = makeToken('ETH');

let mockTokens: BridgeToken[] = [];

jest.mock('../QuickBuy/hooks/usePayWithTokens', () => ({
  usePayWithTokens: () => ({ options: mockTokens }),
}));

describe('TokenPickerList', () => {
  beforeEach(() => {
    mockTokens = [USDC, ETH];
  });

  it('renders a row for each token', () => {
    render(<TokenPickerList selectedToken={null} onSelect={jest.fn()} />);

    expect(screen.getByText('USDC Token')).toBeOnTheScreen();
    expect(screen.getByText('ETH Token')).toBeOnTheScreen();
  });

  it('marks the selected token', () => {
    render(<TokenPickerList selectedToken={USDC} onSelect={jest.fn()} />);

    expect(screen.getByTestId('row-USDC Token')).toBeSelected();
    expect(screen.getByTestId('row-ETH Token')).not.toBeSelected();
  });

  it('calls onSelect with the pressed token', () => {
    const onSelect = jest.fn();
    render(<TokenPickerList selectedToken={null} onSelect={onSelect} />);

    fireEvent.press(screen.getByTestId('row-ETH Token'));

    expect(onSelect).toHaveBeenCalledWith(ETH);
  });

  it('applies the filter prop to narrow the list', () => {
    render(
      <TokenPickerList
        selectedToken={null}
        onSelect={jest.fn()}
        filter={(t) => t.symbol === 'USDC'}
      />,
    );

    expect(screen.getByText('USDC Token')).toBeOnTheScreen();
    expect(screen.queryByText('ETH Token')).toBeNull();
  });
});
