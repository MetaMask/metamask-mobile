import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
import BenefitCard from './BenefitCard';
import { strings } from '../../../../../../locales/i18n';
import { ThemeContext, mockTheme } from '../../../../../util/theme';
import { AppThemeKey } from '../../../../../util/theme/models';

const TEST_ID = 'benefit-card';

describe('BenefitCard', () => {
  it('shows the title, the rate, and the earnings', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$690.88"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(`${TEST_ID}-title`)).toHaveTextContent('Money');
    expect(getByTestId(`${TEST_ID}-rate`)).toHaveTextContent('7% APY');
    expect(getByTestId(`${TEST_ID}-earnings`)).toHaveTextContent('+$690.88');
  });

  it('shows a lock and hides the earnings when locked', () => {
    const { getByTestId, queryByTestId } = render(
      <BenefitCard
        title="Card"
        rate="4% Back"
        earnings="+$420.88"
        isLocked
        lockLabel="Locked during free trial"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(`${TEST_ID}-lock`)).toHaveProp(
      'accessibilityLabel',
      'Locked during free trial',
    );
    expect(queryByTestId(`${TEST_ID}-earnings`)).toBeNull();
  });

  it('renders when the shape is flipped', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Card"
        rate="4% Back"
        earnings="+$420.88"
        isFlipped
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID)).toBeOnTheScreen();
  });

  it('uses a different earnings color for zero than for earnings above zero', () => {
    const getColor = (hasEarnings: boolean) => {
      const { getByTestId, unmount } = render(
        <BenefitCard
          title="Money"
          rate="7% APY"
          earnings="$0.00"
          hasEarnings={hasEarnings}
          testID={TEST_ID}
        />,
      );
      const style = StyleSheet.flatten(
        getByTestId(`${TEST_ID}-earnings`).props.style,
      );
      unmount();
      return style?.color;
    };

    const zeroColor = getColor(false);
    const positiveColor = getColor(true);

    expect(zeroColor).toBeDefined();
    expect(positiveColor).toBeDefined();
    expect(zeroColor).not.toBe(positiveColor);
  });

  it('shows earnings above zero in the same color as the rate', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$4.20"
        testID={TEST_ID}
      />,
    );

    expect(
      StyleSheet.flatten(getByTestId(`${TEST_ID}-earnings`).props.style)?.color,
    ).toBe(
      StyleSheet.flatten(getByTestId(`${TEST_ID}-rate`).props.style)?.color,
    );
  });
});

describe('BenefitCard press', () => {
  it('calls onPress when the card is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$1.00"
        onPress={onPress}
        testID={TEST_ID}
      />,
    );

    fireEvent.press(getByTestId(TEST_ID));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is a button only when onPress is passed', () => {
    const { getByTestId, rerender } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$1.00"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID).props.accessibilityRole).toBeUndefined();

    rerender(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$1.00"
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID).props.accessibilityRole).toBe('button');
  });
});

describe('BenefitCard shape colors', () => {
  const renderWithTheme = (themeAppearance: AppThemeKey) =>
    render(
      <ThemeContext.Provider value={{ ...mockTheme, themeAppearance }}>
        <BenefitCard
          title="Money"
          rate="7% APY"
          earnings="$0.00"
          testID={TEST_ID}
        />
      </ThemeContext.Provider>,
    );

  it('fills the card with a light tint in the light theme', () => {
    const shapePaths = renderWithTheme(AppThemeKey.light).UNSAFE_getAllByType(
      Path,
    );
    const fillPath = shapePaths.find(
      (path) => path.props.fillOpacity !== undefined,
    );

    expect(fillPath?.props.fill).toBe('black');
    expect(fillPath?.props.fillOpacity).toBe(0.04);
  });

  it('keeps the Figma white fill in the dark theme', () => {
    const shapePaths = renderWithTheme(AppThemeKey.dark).UNSAFE_getAllByType(
      Path,
    );
    const fillPath = shapePaths.find(
      (path) => path.props.fillOpacity !== undefined,
    );

    expect(fillPath?.props.fill).toBe('white');
    expect(fillPath?.props.fillOpacity).toBe(0.125);
  });
});

describe('BenefitCard screen reader label', () => {
  it('groups the card into one stop with the earnings', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Money"
        rate="7% APY"
        earnings="+$4.20"
        testID={TEST_ID}
      />,
    );

    const card = getByTestId(TEST_ID);

    expect(card.props.accessible).toBe(true);
    expect(card.props.accessibilityLabel).toBe(
      `Money, 7% APY, ${strings('pro_hub.your_benefits.earnings')} +$4.20`,
    );
  });

  it('reads the lock label instead of the earnings while locked', () => {
    const { getByTestId } = render(
      <BenefitCard
        title="Card"
        rate="4% Back"
        earnings="$0.00"
        isLocked
        lockLabel="Locked during free trial"
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID).props.accessibilityLabel).toBe(
      'Card, 4% Back, Locked during free trial',
    );
  });
});
