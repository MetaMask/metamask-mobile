import React from 'react';
import { Pressable, Text } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ListItemSelect } from '@metamask/design-system-react-native';
import { TokenPickerList, type PayWithOption } from './TokenPickerList';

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
    disabled={props.disabled}
    onPress={props.onPress}
    accessibilityState={{ selected: props.isSelected ?? false }}
  >
    <Text>{props.title as string}</Text>
    <Text>{props.value}</Text>
  </Pressable>
));

jest.mock('../QuickBuy/components/QuickBuyTokenIcon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatToken: (v: number, s: string) => `${v} ${s}`,
  }),
}));

const makeToken = (symbol: string) =>
  ({
    id: symbol,
    symbol,
    name: `${symbol} Token`,
    address: `0x${symbol}`,
    chainId: '0x1',
    decimals: 18,
    balance: '10',
    balanceFiat: 'CA$100',
  }) satisfies PayWithOption;

const usdc = makeToken('USDC');
const eth = makeToken('ETH');
const tokens = [usdc, eth];

describe('TokenPickerList', () => {
  it('renders a row for each token', () => {
    render(
      <TokenPickerList
        options={tokens}
        selectedOptionId={null}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByText('USDC Token')).toBeOnTheScreen();
    expect(screen.getByText('ETH Token')).toBeOnTheScreen();
    expect(screen.getAllByText('CA$100')).toHaveLength(2);
  });

  it('marks the selected token', () => {
    render(
      <TokenPickerList
        options={tokens}
        selectedOptionId={usdc.id}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByTestId('row-USDC Token')).toBeSelected();
    expect(screen.getByTestId('row-ETH Token')).not.toBeSelected();
  });

  it('calls onSelect with the pressed token ID', () => {
    const onSelect = jest.fn();
    render(
      <TokenPickerList
        options={tokens}
        selectedOptionId={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId('row-ETH Token'));

    expect(onSelect).toHaveBeenCalledWith(eth.id);
  });

  it('prevents selection of a disabled option', () => {
    const onSelect = jest.fn();

    render(
      <TokenPickerList
        options={[{ ...usdc, disabled: true }]}
        selectedOptionId={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId('row-USDC Token'));

    expect(onSelect).not.toHaveBeenCalled();
  });
});
