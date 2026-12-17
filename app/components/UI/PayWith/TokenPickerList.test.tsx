import React from 'react';
import { Pressable, Text } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ListItemSelect } from '@metamask/design-system-react-native';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { TokenPickerList } from './TokenPickerList';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import type { WalletPayToken } from '#app/selectors/payTokens';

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

const USDC = {
  ...usdcSolanaAsset,
  balanceInSelectedCurrency: '€0',
};

const ETH = {
  id: 'eip155:1/slip44:60',
  chainId: 'eip155:1',
  metadata: { type: 'native', symbol: 'ETH', name: 'ETH Token', decimals: 18 },
  balance: { amount: '0.05' },
  price: {
    assetPriceType: 'fungible',
    price: 2000,
    usdPrice: 2200,
    lastUpdated: 1,
  },
  fiatValue: 100,
  balanceInSelectedCurrency: '€100',
} satisfies WalletPayToken;

const tokens = [USDC, ETH];

const renderPicker: typeof render = (element, options) =>
  render(
    <Provider store={configureStore({ reducer: () => ({}) })}>
      {element}
    </Provider>,
    options,
  );

describe('TokenPickerList', () => {
  it('renders a row for each token', () => {
    renderPicker(<TokenPickerList tokens={tokens} onSelect={jest.fn()} />);

    expect(screen.getByText('USD Coin')).toBeOnTheScreen();
    expect(screen.getByText('ETH Token')).toBeOnTheScreen();
    expect(screen.getByText('€0')).toBeOnTheScreen();
    expect(screen.getByText('€100')).toBeOnTheScreen();
  });

  it('marks the selected token', () => {
    renderPicker(
      <TokenPickerList
        tokens={tokens}
        selectedAssetId={USDC.id}
        onSelect={jest.fn()}
      />,
    );

    expect(screen.getByTestId('row-USD Coin')).toBeSelected();
    expect(screen.getByTestId('row-ETH Token')).not.toBeSelected();
  });

  it('calls onSelect with the pressed token', () => {
    const onSelect = jest.fn();
    renderPicker(<TokenPickerList tokens={tokens} onSelect={onSelect} />);

    fireEvent.press(screen.getByTestId('row-ETH Token'));

    expect(onSelect).toHaveBeenCalledWith(ETH);
  });

  it('filters to tokens in allowedMethods', () => {
    renderPicker(
      <TokenPickerList
        tokens={tokens}
        onSelect={jest.fn()}
        allowedMethods={[USDC.id]}
      />,
    );

    expect(screen.getByText('USD Coin')).toBeOnTheScreen();
    expect(screen.queryByText('ETH Token')).toBeNull();
  });
});
