import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import FilterBar, { FilterButton } from './FilterBar';

describe('FilterButton', () => {
  const defaultProps = {
    testID: 'filter-btn',
    label: 'Test Label',
    onPress: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label text', () => {
    const { getByText } = renderWithProvider(
      <FilterButton {...defaultProps} />,
    );
    expect(getByText('Test Label')).toBeOnTheScreen();
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <FilterButton {...defaultProps} onPress={onPress} />,
    );
    fireEvent.press(getByTestId('filter-btn'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is disabled when disabled prop is true', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <FilterButton {...defaultProps} onPress={onPress} disabled />,
    );
    const btn = getByTestId('filter-btn');
    expect(btn.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is enabled by default', () => {
    const { getByTestId } = renderWithProvider(
      <FilterButton {...defaultProps} />,
    );
    expect(
      getByTestId('filter-btn').props.accessibilityState?.disabled,
    ).toBeFalsy();
  });

  it('renders the label with one-line tail truncation by default', () => {
    const { getByText } = renderWithProvider(
      <FilterButton {...defaultProps} />,
    );
    const text = getByText('Test Label');
    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.ellipsizeMode).toBe('tail');
  });

  it('applies twClassName for layout overrides', () => {
    const { getByTestId } = renderWithProvider(
      <FilterButton {...defaultProps} twClassName="px-2" />,
    );
    expect(getByTestId('filter-btn')).toBeOnTheScreen();
  });
});

describe('FilterBar', () => {
  const defaultProps = {
    priceChangeButtonText: '24h %',
    onPriceChangePress: jest.fn(),
    networkName: 'All Networks',
    onNetworkPress: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders price-change button with correct label', () => {
    const { getByText } = renderWithProvider(<FilterBar {...defaultProps} />);
    expect(getByText('24h %')).toBeOnTheScreen();
  });

  it('renders network button with correct label', () => {
    const { getByText } = renderWithProvider(<FilterBar {...defaultProps} />);
    expect(getByText('All Networks')).toBeOnTheScreen();
  });

  it('calls onPriceChangePress when price-change button is pressed', () => {
    const onPriceChangePress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <FilterBar {...defaultProps} onPriceChangePress={onPriceChangePress} />,
    );
    fireEvent.press(getByTestId('price-change-button'));
    expect(onPriceChangePress).toHaveBeenCalledTimes(1);
  });

  it('calls onNetworkPress when network button is pressed', () => {
    const onNetworkPress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <FilterBar {...defaultProps} onNetworkPress={onNetworkPress} />,
    );
    fireEvent.press(getByTestId('all-networks-button'));
    expect(onNetworkPress).toHaveBeenCalledTimes(1);
  });

  it('disables price-change button when isPriceChangeDisabled is true', () => {
    const onPriceChangePress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <FilterBar
        {...defaultProps}
        onPriceChangePress={onPriceChangePress}
        isPriceChangeDisabled
      />,
    );
    const btn = getByTestId('price-change-button');
    expect(btn.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(btn);
    expect(onPriceChangePress).not.toHaveBeenCalled();
  });

  it('price-change button is enabled by default', () => {
    const { getByTestId } = renderWithProvider(<FilterBar {...defaultProps} />);
    expect(
      getByTestId('price-change-button').props.accessibilityState?.disabled,
    ).toBeFalsy();
  });

  it('renders extra filters when provided', () => {
    const { getByTestId } = renderWithProvider(
      <FilterBar
        {...defaultProps}
        extraFilters={
          <FilterButton
            testID="extra-filter"
            label="Extra"
            onPress={jest.fn()}
          />
        }
      />,
    );
    expect(getByTestId('extra-filter')).toBeOnTheScreen();
  });

  it('renders without extra filters', () => {
    const { queryByTestId } = renderWithProvider(
      <FilterBar {...defaultProps} />,
    );
    expect(queryByTestId('extra-filter')).toBeNull();
  });
});

describe('FilterButton className', () => {
  const props = { testID: 'filter-btn', label: 'Label', onPress: jest.fn() };

  it('applies className alongside the base shrink-0 class', () => {
    const { getByTestId } = renderWithProvider(
      <FilterButton {...props} className="mb-3" />,
    );

    expect(StyleSheet.flatten(getByTestId('filter-btn').props.style)).toEqual(
      expect.objectContaining({ flexShrink: 0, marginBottom: 12 }),
    );
  });

  it('still applies the deprecated twClassName alongside className', () => {
    const { getByTestId } = renderWithProvider(
      <FilterButton {...props} twClassName="mt-2" className="mb-3" />,
    );

    expect(StyleSheet.flatten(getByTestId('filter-btn').props.style)).toEqual(
      expect.objectContaining({ marginTop: 8, marginBottom: 12 }),
    );
  });
});
