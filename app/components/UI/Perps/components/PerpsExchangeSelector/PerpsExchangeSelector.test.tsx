import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PerpsExchangeSelector from './PerpsExchangeSelector';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';

jest.mock('../PerpsProviderLogos', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ testID }: { testID?: string }) => (
      <View testID={testID ?? 'mock-provider-logos'} />
    ),
  };
});

describe('PerpsExchangeSelector', () => {
  const options = [
    { providerId: 'hyperliquid' as const, count: 2 },
    { providerId: 'lighter' as const, count: 4 },
  ];

  it('renders one segment per exchange with its count', () => {
    const { getByText, getByTestId } = render(
      <PerpsExchangeSelector
        options={options}
        value="hyperliquid"
        onChange={jest.fn()}
        testID="exchange-selector"
      />,
    );

    expect(
      getByText(`${PROVIDER_DISPLAY_INFO.hyperliquid.name} (2)`),
    ).toBeOnTheScreen();
    expect(
      getByText(`${PROVIDER_DISPLAY_INFO.lighter.name} (4)`),
    ).toBeOnTheScreen();
    expect(
      getByTestId('exchange-selector-option-hyperliquid'),
    ).toBeOnTheScreen();
    expect(getByTestId('exchange-selector-option-lighter')).toBeOnTheScreen();
  });

  it('reports the selected exchange', () => {
    const onChange = jest.fn();
    const { getByTestId } = render(
      <PerpsExchangeSelector
        options={options}
        value="hyperliquid"
        onChange={onChange}
        testID="exchange-selector"
      />,
    );

    fireEvent.press(getByTestId('exchange-selector-option-lighter'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('lighter');
  });

  it('exposes each segment as a tab with its selected state', () => {
    const { getByTestId } = render(
      <PerpsExchangeSelector
        options={options}
        value="lighter"
        onChange={jest.fn()}
        testID="exchange-selector"
      />,
    );

    expect(getByTestId('exchange-selector-option-hyperliquid')).toHaveProp(
      'accessibilityRole',
      'tab',
    );
    expect(getByTestId('exchange-selector-option-hyperliquid')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: false }),
    );
    expect(getByTestId('exchange-selector-option-lighter')).toHaveProp(
      'accessibilityRole',
      'tab',
    );
    expect(getByTestId('exchange-selector-option-lighter')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true }),
    );
  });
});
