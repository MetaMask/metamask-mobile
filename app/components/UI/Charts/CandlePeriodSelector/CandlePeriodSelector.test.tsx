import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import {
  FilterButton,
  FilterButtonGroup,
  FilterButtonVariant,
  SelectButton,
  TextVariant,
} from '@metamask/design-system-react-native';
import { CandlePeriod } from '@metamask/perps-controller';
import CandlePeriodSelector, {
  getCandlePeriodLabel,
  type CandlePeriodOption,
} from './CandlePeriodSelector';
import renderWithProvider from '../../../../util/test/renderWithProvider';

const mockOnPeriodChange = jest.fn();
const mockOnMorePress = jest.fn();
const CUSTOM_CANDLE_PERIODS = [
  { label: '1m', value: CandlePeriod.OneMinute },
  { label: '1h', value: CandlePeriod.OneHour },
  { label: '1d', value: CandlePeriod.OneDay },
] as const satisfies readonly CandlePeriodOption[];

describe('CandlePeriodSelector', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders with default candle periods', () => {
    const { getByText } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    expect(getByText('1m')).toBeOnTheScreen();
    expect(getByText('5m')).toBeOnTheScreen();
    expect(getByText('15m')).toBeOnTheScreen();
    expect(getByText('1h')).toBeOnTheScreen();
    expect(getByText('1d')).toBeOnTheScreen();
  });

  it('calls onPeriodChange when period button is pressed', () => {
    const { getByText } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    fireEvent.press(getByText('1h'));

    expect(mockOnPeriodChange).toHaveBeenCalledWith(CandlePeriod.OneHour);
  });

  it('calls onMorePress when more button is pressed', () => {
    const testID = 'test-candle-selector';
    const { getByTestId } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
        testID={testID}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    fireEvent.press(getByTestId(`${testID}-more-button`));

    expect(mockOnMorePress).toHaveBeenCalled();
  });

  it('displays selected period label in more button when non-default period is selected', () => {
    const { getByText } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.ThreeMinutes}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    expect(getByText('3m')).toBeOnTheScreen();
  });

  it('renders the configured visible periods', () => {
    const { getByText, queryByText } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
        visiblePeriods={CUSTOM_CANDLE_PERIODS}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    expect(getByText('1m')).toBeOnTheScreen();
    expect(getByText('1h')).toBeOnTheScreen();
    expect(getByText('1d')).toBeOnTheScreen();
    expect(queryByText('3min')).not.toBeOnTheScreen();
  });

  it('routes configured period presses through onPeriodChange', () => {
    const { getByText } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        onPeriodChange={mockOnPeriodChange}
        onMorePress={mockOnMorePress}
        visiblePeriods={CUSTOM_CANDLE_PERIODS}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    fireEvent.press(getByText('1h'));

    expect(mockOnPeriodChange).toHaveBeenCalledWith(CandlePeriod.OneHour);
  });

  it('centers the default candle period group', () => {
    const testID = 'test-candle-selector';
    const { UNSAFE_getByType } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        testID={testID}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    expect(UNSAFE_getByType(FilterButtonGroup).props.className).toBe(
      'gap-1 grow justify-center',
    );
  });

  it('applies a configured candle period group alignment', () => {
    const testID = 'test-candle-selector';
    const { UNSAFE_getByType } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        groupTwClassName="gap-1 grow justify-start"
        testID={testID}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    expect(UNSAFE_getByType(FilterButtonGroup).props.className).toBe(
      'gap-1 grow justify-start',
    );
  });

  it('applies configured compact period-button styling', () => {
    const { UNSAFE_getAllByType, UNSAFE_getByType } = renderWithProvider(
      <CandlePeriodSelector
        selectedPeriod={CandlePeriod.OneMinute}
        filterVariant={FilterButtonVariant.Secondary}
        periodButtonTwClassName="h-7 rounded px-1"
        moreButtonTwClassName="h-7 rounded px-1"
        textVariant={TextVariant.BodyXs}
      />,
      { state: { engine: { backgroundState: {} } } },
    );

    const periodButton = UNSAFE_getAllByType(FilterButton)[0];
    const periodGroup = UNSAFE_getByType(FilterButtonGroup);
    const moreButton = UNSAFE_getByType(SelectButton);

    expect(periodGroup.props.variant).toBe(FilterButtonVariant.Secondary);
    expect(periodButton.props.className).toBe('h-7 rounded px-1');
    expect(periodButton.props.textProps).toEqual({
      variant: TextVariant.BodyXs,
    });
    expect(moreButton.props.className).toBe('h-7 rounded px-1');
    expect(moreButton.props.textProps).toEqual({
      variant: TextVariant.BodyXs,
    });
  });

  describe('fillWidth', () => {
    it('drops the scrolling group so the periods can share the width', () => {
      const { UNSAFE_queryByType } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          fillWidth
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      expect(UNSAFE_queryByType(FilterButtonGroup)).toBeNull();
    });

    it('stretches every period button and leaves More at its own width', () => {
      const { UNSAFE_getAllByType, UNSAFE_getByType } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          periodButtonTwClassName="h-8 rounded-lg px-1"
          moreButtonTwClassName="h-8 rounded-lg px-1"
          fillWidth
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      const periodButtons = UNSAFE_getAllByType(FilterButton);

      expect(periodButtons).toHaveLength(CUSTOM_CANDLE_PERIODS.length);
      periodButtons.forEach((periodButton) => {
        expect(periodButton.props.className).toBe(
          'min-w-0 flex-1 h-8 rounded-lg px-1',
        );
      });
      expect(UNSAFE_getByType(SelectButton).props.className).toBe(
        'shrink-0 h-8 rounded-lg px-1',
      );
    });

    it('scales period labels so the unit stays visible in the shared row', () => {
      const { UNSAFE_getAllByType } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          textVariant={TextVariant.BodySm}
          fillWidth
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      UNSAFE_getAllByType(FilterButton).forEach((periodButton) => {
        expect(periodButton.props.textProps).toEqual(
          expect.objectContaining({
            variant: TextVariant.BodySm,
            adjustsFontSizeToFit: true,
            minimumFontScale: 0.7,
            numberOfLines: 1,
          }),
        );
      });
    });

    it('marks the selected period as selected for assistive technology', () => {
      const { UNSAFE_getAllByType } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneHour}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          fillWidth
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      const selectedStates = UNSAFE_getAllByType(FilterButton).map(
        (periodButton) => ({
          isSelected: periodButton.props.isSelected,
          accessibilityState: periodButton.props.accessibilityState,
        }),
      );

      expect(selectedStates).toEqual([
        { isSelected: false, accessibilityState: { selected: false } },
        { isSelected: true, accessibilityState: { selected: true } },
        { isSelected: false, accessibilityState: { selected: false } },
      ]);
    });

    it('routes period presses through onPeriodChange', () => {
      const { getByText } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          onPeriodChange={mockOnPeriodChange}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          fillWidth
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      fireEvent.press(getByText('1d'));

      expect(mockOnPeriodChange).toHaveBeenCalledWith(CandlePeriod.OneDay);
    });

    it('routes More presses through onMorePress', () => {
      const testID = 'test-candle-selector';
      const { getByTestId } = renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          onMorePress={mockOnMorePress}
          visiblePeriods={CUSTOM_CANDLE_PERIODS}
          fillWidth
          testID={testID}
        />,
        { state: { engine: { backgroundState: {} } } },
      );

      fireEvent.press(getByTestId(`${testID}-more-button`));

      expect(mockOnMorePress).toHaveBeenCalled();
    });
  });
});

describe('getCandlePeriodLabel', () => {
  it('resolves the label for known minute-scale periods', () => {
    expect(getCandlePeriodLabel(CandlePeriod.OneMinute)).toBe('1m');
    expect(getCandlePeriodLabel(CandlePeriod.FifteenMinutes)).toBe('15m');
  });

  it('resolves the label for known hour-scale periods', () => {
    expect(getCandlePeriodLabel(CandlePeriod.OneHour)).toBe('1h');
    expect(getCandlePeriodLabel(CandlePeriod.FourHours)).toBe('4h');
  });

  it('distinguishes 1m (minute) from 1M (month) using case-sensitive matching', () => {
    // Regression: previously a case-insensitive compare returned '1m' for '1M'.
    expect(getCandlePeriodLabel(CandlePeriod.OneMinute)).toBe('1m');
    expect(getCandlePeriodLabel(CandlePeriod.OneMonth)).toBe('1M');
  });

  it('falls back to the raw string for unknown periods', () => {
    expect(getCandlePeriodLabel('99z')).toBe('99z');
  });

  describe('className', () => {
    const renderSelector = (props: Record<string, string>) =>
      renderWithProvider(
        <CandlePeriodSelector
          selectedPeriod={CandlePeriod.OneMinute}
          testID="selector"
          {...props}
        />,
        { state: { engine: { backgroundState: {} } } },
      );

    it('replaces the default root classes with className', () => {
      const { getByTestId } = renderSelector({ className: 'mb-3' });

      const style = StyleSheet.flatten(getByTestId('selector').props.style);
      expect(style).toEqual(expect.objectContaining({ marginBottom: 12 }));
      expect(style).not.toHaveProperty('paddingVertical');
    });

    it('lets className win over the deprecated twClassName', () => {
      const { getByTestId } = renderSelector({
        twClassName: 'mt-2',
        className: 'mb-3',
      });

      const style = StyleSheet.flatten(getByTestId('selector').props.style);
      expect(style).toEqual(expect.objectContaining({ marginBottom: 12 }));
      expect(style).not.toHaveProperty('marginTop');
    });

    it('still honors the deprecated twClassName on its own', () => {
      const { getByTestId } = renderSelector({ twClassName: 'mt-2' });

      expect(StyleSheet.flatten(getByTestId('selector').props.style)).toEqual(
        expect.objectContaining({ marginTop: 8 }),
      );
    });
  });
});
