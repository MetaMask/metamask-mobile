import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { IconName } from '@metamask/design-system-react-native';
import { darkTheme, lightTheme } from '@metamask/design-tokens';
import { Theme, ThemeProvider } from '@metamask/design-system-twrnc-preset';
import { PredictChip } from './PredictChip';

const TEST_ID = 'predict-chip';
const ICON_TEST_ID = 'predict-chip-icon';

const renderChip = (
  props: Partial<React.ComponentProps<typeof PredictChip>> = {},
): ReturnType<typeof render> =>
  render(
    <PredictChip
      testID={TEST_ID}
      label="Politics"
      onPress={jest.fn()}
      {...props}
    />,
  );

const grantPress = (target: ReturnType<typeof screen.getByTestId>): void =>
  fireEvent(target, 'responderGrant', {
    persist: jest.fn(),
    nativeEvent: {
      locationX: 0,
      locationY: 0,
      pageX: 0,
      pageY: 0,
      timestamp: 0,
      touches: [],
      changedTouches: [],
    },
  });

describe('PredictChip', () => {
  it('renders its label as a button', () => {
    renderChip();

    expect(screen.getByRole('button', { name: 'Politics' })).toHaveTextContent(
      'Politics',
    );
  });

  it('draws no icon when none is given', () => {
    renderChip();

    expect(screen.queryByTestId(ICON_TEST_ID)).not.toBeOnTheScreen();
  });

  it('draws the given icon with its test ID before the label', () => {
    renderChip({ icon: IconName.Global, iconTestID: ICON_TEST_ID });

    expect(screen.getByTestId(ICON_TEST_ID)).toHaveProp(
      'name',
      IconName.Global,
    );
    expect(
      StyleSheet.flatten(screen.getByTestId(ICON_TEST_ID).props.style),
    ).toMatchObject({
      width: 16,
      height: 16,
      color: lightTheme.colors.icon.default,
    });
  });

  it('reports the press', () => {
    const onPress = jest.fn();
    renderChip({ onPress });

    fireEvent.press(screen.getByTestId(TEST_ID));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('carries no selected state when selected is not given', () => {
    renderChip();

    expect(
      screen.getByTestId(TEST_ID).props.accessibilityState?.selected,
    ).toBeUndefined();
  });

  it.each([
    [true, { selected: true }],
    [false, { selected: false }],
  ])(
    'reports selected %s as the accessibility state',
    (selected, accessibilityState) => {
      renderChip({ selected });

      expect(screen.getByTestId(TEST_ID)).toHaveProp(
        'accessibilityState',
        accessibilityState,
      );
    },
  );

  it.each([
    ['unselected', false],
    ['selected', true],
  ])('keeps the same outline when %s', (_case, selected) => {
    renderChip({ selected });

    expect(screen.getByTestId(TEST_ID)).toHaveStyle({
      minHeight: 40,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: lightTheme.colors.border.muted,
      paddingLeft: 12,
      paddingRight: 12,
      gap: 6,
    });
  });

  it('draws an unselected chip on the elevated1 surface with default text', () => {
    renderChip({ selected: false });

    expect(screen.getByTestId(TEST_ID)).toHaveStyle({
      backgroundColor: lightTheme.colors.background.elevated1,
    });
    expect(screen.getByText('Politics')).toHaveStyle({
      fontSize: 14,
      lineHeight: 22,
      color: lightTheme.colors.text.default,
    });
  });

  it('fills a selected chip with the icon default colour and an inverse label', () => {
    renderChip({
      selected: true,
      icon: IconName.Global,
      iconTestID: ICON_TEST_ID,
    });

    expect(screen.getByTestId(TEST_ID)).toHaveStyle({
      backgroundColor: lightTheme.colors.icon.default,
    });
    expect(screen.getByText('Politics')).toHaveStyle({
      color: lightTheme.colors.info.inverse,
    });
    expect(
      StyleSheet.flatten(screen.getByTestId(ICON_TEST_ID).props.style),
    ).toMatchObject({ color: lightTheme.colors.icon.inverse });
  });

  it('draws a selected chip on the dark theme fill in dark mode', () => {
    render(
      <ThemeProvider theme={Theme.Dark}>
        <PredictChip
          testID={TEST_ID}
          label="Politics"
          onPress={jest.fn()}
          selected
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId(TEST_ID)).toHaveStyle({
      backgroundColor: darkTheme.colors.icon.default,
      borderColor: darkTheme.colors.border.muted,
    });
  });

  it('applies the muted pressed fill to an unselected chip while pressed', () => {
    renderChip({ selected: false });
    const chip = screen.getByTestId(TEST_ID);

    grantPress(chip);

    expect(chip).toHaveStyle({
      backgroundColor: lightTheme.colors.background.mutedPressed,
    });
  });

  it('keeps the selected fill while a selected chip is pressed', () => {
    renderChip({ selected: true });
    const chip = screen.getByTestId(TEST_ID);

    grantPress(chip);

    expect(chip).toHaveStyle({
      backgroundColor: lightTheme.colors.icon.default,
    });
  });
});
