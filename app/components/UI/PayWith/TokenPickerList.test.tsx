import React from 'react';
import { Pressable, Text } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ListItemSelect } from '@metamask/design-system-react-native';
import { TokenPickerList } from './TokenPickerList';
import type { BridgeToken } from '#app/components/UI/Bridge/types';

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  return { ScrollView: RN.ScrollView };
});

jest.mock('@metamask/design-system-react-native', () => ({
  AvatarTokenSize: { Md: 'Md' },
  ContentVariant: { TwoLines: 'TwoLines' },
  ListItemSelect: jest.fn(),
}));

jest.mocked(ListItemSelect).mockImplementation((props) => (
  <Pressable
    testID={`row-${props.title as string}`}
    onPress={props.onPress}
    accessibilityState={{ selected: props.isSelected ?? false }}
  >
    <Text>{props.title as string}</Text>
  </Pressable>
));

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

const usdc = makeToken('USDC');
const eth = makeToken('ETH');
const tokens = [usdc, eth];

describe('TokenPickerList', () => {
  it('renders a row for each token', () => {
    render(
      <TokenPickerList
        tokens={tokens}
        selectedToken={null}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByText('USDC Token')).toBeOnTheScreen();
    expect(screen.getByText('ETH Token')).toBeOnTheScreen();
  });

  it('marks the selected token', () => {
    render(
      <TokenPickerList
        tokens={tokens}
        selectedToken={usdc}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByTestId('row-USDC Token')).toBeSelected();
    expect(screen.getByTestId('row-ETH Token')).not.toBeSelected();
  });

  it('calls onSelect with the pressed token', () => {
    const onSelect = jest.fn();
    render(
      <TokenPickerList
        tokens={tokens}
        selectedToken={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId('row-ETH Token'));

    expect(onSelect).toHaveBeenCalledWith(eth);
  });

  it('filters to tokens in allowedMethods', () => {
    render(
      <TokenPickerList
        tokens={tokens}
        selectedToken={null}
        onSelect={jest.fn()}
        allowedMethods={['0xUSDC']}
      />,
    );

    expect(screen.getByText('USDC Token')).toBeOnTheScreen();
    expect(screen.queryByText('ETH Token')).toBeNull();
  });
});
