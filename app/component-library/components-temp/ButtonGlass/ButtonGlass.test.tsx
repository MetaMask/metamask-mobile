import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { GlassView } from 'expo-glass-effect';
import { ButtonVariant } from '@metamask/design-system-react-native';
import { lightTheme } from '@metamask/design-tokens';
import ButtonGlass from './ButtonGlass';

const TINT = lightTheme.colors.success.default;
import { GLASS_SURFACE_SHEEN_TEST_ID } from '../BoxGlass';

let mockIsGlassEnabled = true;
jest.mock('../../hooks/useLiquidGlass', () => {
  const actual = jest.requireActual('../../hooks/useLiquidGlass');
  return {
    ...actual,
    useLiquidGlass: () => ({
      ...actual.useLiquidGlass(),
      isGlassEnabled: mockIsGlassEnabled,
    }),
  };
});

describe('ButtonGlass', () => {
  beforeEach(() => {
    mockIsGlassEnabled = true;
  });

  it('renders the regular button where the OS cannot draw glass', () => {
    mockIsGlassEnabled = false;

    const { getByText, UNSAFE_queryAllByType } = render(
      <ButtonGlass isGlass onPress={jest.fn()}>
        Skip
      </ButtonGlass>,
    );

    expect(getByText('Skip')).toBeOnTheScreen();
    expect(UNSAFE_queryAllByType(GlassView)).toHaveLength(0);
  });

  it('renders the regular secondary button without glass', () => {
    const { getByText, queryByTestId } = render(
      <ButtonGlass isGlass={false} onPress={jest.fn()}>
        Skip
      </ButtonGlass>,
    );

    expect(getByText('Skip')).toBeOnTheScreen();
    expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).not.toBeOnTheScreen();
  });

  it('draws the button on the glass sheen and keeps it pressable', () => {
    const onPress = jest.fn();
    const { getByTestId, getByText } = render(
      <ButtonGlass isGlass onPress={onPress} testID="skip">
        Skip
      </ButtonGlass>,
    );

    expect(getByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toBeOnTheScreen();
    expect(getByText('Skip')).toBeOnTheScreen();

    fireEvent.press(getByTestId('skip'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws clear glass without the sheen when hasSheen is false', () => {
    const { getByText, queryByTestId, UNSAFE_getByType } = render(
      <ButtonGlass isGlass hasSheen={false} onPress={jest.fn()}>
        Sell
      </ButtonGlass>,
    );

    expect(getByText('Sell')).toBeOnTheScreen();
    expect(UNSAFE_getByType(GlassView)).toBeTruthy();
    expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).not.toBeOnTheScreen();
  });

  it('does not fire while disabled', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <ButtonGlass isGlass isDisabled onPress={onPress} testID="skip">
        Skip
      </ButtonGlass>,
    );

    fireEvent.press(getByTestId('skip'));

    expect(onPress).not.toHaveBeenCalled();
  });

  it('draws glass by default', () => {
    const { getByTestId } = render(
      <ButtonGlass onPress={jest.fn()}>Skip</ButtonGlass>,
    );

    expect(getByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toBeOnTheScreen();
  });

  it('renders primary as the plain button, without glass', () => {
    const onPress = jest.fn();
    const { getByTestId, getByText, queryByTestId, UNSAFE_queryByType } =
      render(
        <ButtonGlass
          isGlass
          variant={ButtonVariant.Primary}
          onPress={onPress}
          testID="add-funds"
        >
          Add funds
        </ButtonGlass>,
      );

    expect(getByText('Add funds')).toBeOnTheScreen();
    expect(UNSAFE_queryByType(GlassView)).toBeNull();
    expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).not.toBeOnTheScreen();

    fireEvent.press(getByTestId('add-funds'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws a tinted primary on glass without the sheen', () => {
    const onPress = jest.fn();
    const { getByTestId, getByText, queryByTestId, UNSAFE_getByType } = render(
      <ButtonGlass
        isGlass
        variant={ButtonVariant.Primary}
        tintColor={TINT}
        onPress={onPress}
        testID="buy"
      >
        Buy
      </ButtonGlass>,
    );

    expect(getByText('Buy')).toBeOnTheScreen();
    expect(UNSAFE_getByType(GlassView).props.tintColor).toBe(TINT);
    expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).not.toBeOnTheScreen();

    fireEvent.press(getByTestId('buy'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders a tinted primary as the plain button where the OS cannot draw glass', () => {
    mockIsGlassEnabled = false;

    const { getByText, UNSAFE_queryByType } = render(
      <ButtonGlass
        isGlass
        variant={ButtonVariant.Primary}
        tintColor={TINT}
        onPress={jest.fn()}
      >
        Buy
      </ButtonGlass>,
    );

    expect(getByText('Buy')).toBeOnTheScreen();
    expect(UNSAFE_queryByType(GlassView)).toBeNull();
  });

  it('renders tertiary as the plain button, without glass', () => {
    const onPress = jest.fn();
    const { getByTestId, getByText, queryByTestId, UNSAFE_queryByType } =
      render(
        <ButtonGlass
          isGlass
          variant={ButtonVariant.Tertiary}
          onPress={onPress}
          testID="upgrade"
        >
          Upgrade
        </ButtonGlass>,
      );

    expect(getByText('Upgrade')).toBeOnTheScreen();
    expect(UNSAFE_queryByType(GlassView)).toBeNull();
    expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).not.toBeOnTheScreen();

    fireEvent.press(getByTestId('upgrade'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('merges className with the deprecated twClassName on the plain button', () => {
    const { getByTestId } = render(
      <ButtonGlass
        isGlass={false}
        testID="skip"
        twClassName="mt-2 mb-3"
        className="mt-4"
      >
        Skip
      </ButtonGlass>,
    );

    expect(StyleSheet.flatten(getByTestId('skip').props.style)).toEqual(
      expect.objectContaining({ marginTop: 16, marginBottom: 12 }),
    );
  });
});
