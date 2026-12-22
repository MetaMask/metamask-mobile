import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { TextVariant } from '@metamask/design-system-react-native';
import {
  ImpactMoment,
  playImpact,
  playSelection,
} from '../../../../../../../util/haptics';
import { PerpsProOrderFormSelectorsIDs } from '../../../../Perps.testIds';
import { usePerpsLocale } from '../../../../hooks/usePerpsLocale';
import { getPerpsProInputAccessoryID } from './PerpsProCompactInput';
import PerpsProSizeInput, {
  type PerpsProSizeInputProps,
} from './PerpsProSizeInput';

jest.mock('../../../../../../../util/haptics');
jest.mock('../../../../hooks/usePerpsLocale', () => ({
  usePerpsLocale: jest.fn(() => 'en-US'),
}));

const mockInputFocus = jest.fn();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const MockReact = jest.requireActual('react');
  const { TextInput } = jest.requireActual('react-native');

  return {
    ...actual,
    Input: MockReact.forwardRef(
      (props: Record<string, unknown>, ref: React.Ref<unknown>) => {
        MockReact.useImperativeHandle(ref, () => ({ focus: mockInputFocus }));
        return MockReact.createElement(TextInput, props);
      },
    ),
  };
});

jest.mock('../../../../components/PerpsSlider', () => 'PerpsSlider');

const host = (name: string) => name as unknown as React.ComponentType<unknown>;
const ids = PerpsProOrderFormSelectorsIDs;

const createSizeSlider = (
  overrides: Partial<PerpsProSizeInputProps['sizeSlider']> = {},
): PerpsProSizeInputProps['sizeSlider'] => ({
  value: 25,
  maximumValue: 100,
  onValueChange: jest.fn(),
  onDragEnd: jest.fn(),
  onDragCancel: jest.fn(),
  ...overrides,
});

const createProps = (
  overrides: Partial<PerpsProSizeInputProps> = {},
): PerpsProSizeInputProps => {
  const { sizeSlider, ...rest } = overrides;
  return {
    value: '',
    onChangeText: jest.fn(),
    denomination: { unit: 'usd' },
    canToggleDenomination: true,
    onToggleDenomination: jest.fn(),
    sizeSlider: createSizeSlider(sizeSlider),
    availableBalance: '$500 available',
    onAddFundsPress: jest.fn(),
    ...rest,
  };
};

const renderInput = (overrides: Partial<PerpsProSizeInputProps> = {}) =>
  render(<PerpsProSizeInput {...createProps(overrides)} />);

describe('PerpsProSizeInput', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(usePerpsLocale).mockReturnValue('en-US');
    jest.mocked(playImpact).mockClear();
    jest.mocked(playSelection).mockClear();
  });

  it('focuses the input when the upper field is pressed', () => {
    renderInput();

    fireEvent.press(screen.getByTestId(ids.SIZE_FIELD));

    expect(mockInputFocus).toHaveBeenCalledTimes(1);
  });

  it('does not focus the input when the denomination toggle is pressed', () => {
    const onToggleDenomination = jest.fn();
    renderInput({ onToggleDenomination });

    fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));

    expect(onToggleDenomination).toHaveBeenCalledTimes(1);
    expect(mockInputFocus).not.toHaveBeenCalled();
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps the editing locale when the app locale changes while focused', () => {
    const onChangeText = jest.fn();
    const props = { value: '1200', onChangeText };
    const { rerender } = renderInput(props);
    const input = screen.getByTestId(ids.SIZE_INPUT);

    expect(input).toHaveProp('value', '1,200');

    fireEvent(input, 'focus');
    jest.mocked(usePerpsLocale).mockReturnValue('de-DE');
    rerender(<PerpsProSizeInput {...createProps(props)} />);

    expect(input).toHaveProp('value', '1,200');

    fireEvent.changeText(input, '1,200');

    expect(onChangeText).toHaveBeenLastCalledWith('1200');

    fireEvent(input, 'blur');

    expect(onChangeText).toHaveBeenCalledTimes(1);
    expect(input).toHaveProp('value', '1.200');
  });

  it('keeps German grouping on the first append before native selection is reported', () => {
    jest.mocked(usePerpsLocale).mockReturnValue('de-DE');
    const onChangeText = jest.fn();
    const ControlledInput = () => {
      const [value, setValue] = React.useState('1200');
      const handleChangeText = (nextValue: string) => {
        onChangeText(nextValue);
        setValue(nextValue);
      };

      return (
        <PerpsProSizeInput
          {...createProps({ value, onChangeText: handleChangeText })}
        />
      );
    };
    render(<ControlledInput />);
    const input = screen.getByTestId(ids.SIZE_INPUT);
    fireEvent(input, 'focus');

    fireEvent.changeText(input, '1.2000');

    expect(onChangeText).toHaveBeenLastCalledWith('12000');
    expect(input).toHaveProp('value', '12.000');
    expect(input).toHaveProp('selection', { start: 6, end: 6 });
  });

  it('preserves grouped magnitude when deleting a German decimal separator', () => {
    jest.mocked(usePerpsLocale).mockReturnValue('de-DE');
    const onChangeText = jest.fn();
    const ControlledInput = () => {
      const [value, setValue] = React.useState('1234.50');
      const handleChangeText = (nextValue: string) => {
        onChangeText(nextValue);
        setValue(nextValue);
      };

      return (
        <PerpsProSizeInput
          {...createProps({ value, onChangeText: handleChangeText })}
        />
      );
    };
    render(<ControlledInput />);
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 6, end: 6 } },
    });
    fireEvent.changeText(input, '1.23450');

    expect(onChangeText).toHaveBeenLastCalledWith('123450');
    expect(input).toHaveProp('value', '123.450');
  });

  it('preserves remaining grouping after deleting a selected German decimal span', () => {
    jest.mocked(usePerpsLocale).mockReturnValue('de-DE');
    const onChangeText = jest.fn();
    const ControlledInput = () => {
      const [value, setValue] = React.useState('1234567.89');
      const handleChangeText = (nextValue: string) => {
        onChangeText(nextValue);
        setValue(nextValue);
      };

      return (
        <PerpsProSizeInput
          {...createProps({ value, onChangeText: handleChangeText })}
        />
      );
    };
    render(<ControlledInput />);
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 5, end: 11 } },
    });
    fireEvent.changeText(input, '1.2349');

    expect(onChangeText).toHaveBeenLastCalledWith('12349');
    expect(input).toHaveProp('value', '12.349');
  });

  it('keeps an external value update when the field blurs', () => {
    const onChangeText = jest.fn();
    const { rerender } = renderInput({ value: '100', onChangeText });
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    rerender(
      <PerpsProSizeInput {...createProps({ value: '200', onChangeText })} />,
    );
    fireEvent(input, 'blur');

    expect(input).toHaveProp('value', '200');
    expect(onChangeText).not.toHaveBeenCalled();
  });

  it('applies external value replacements immediately while focused', () => {
    const onChangeText = jest.fn();
    const { rerender } = renderInput({ onChangeText });
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    fireEvent.changeText(input, '1000');
    rerender(
      <PerpsProSizeInput {...createProps({ value: '1000', onChangeText })} />,
    );

    expect(input).toHaveProp('value', '1,000');

    rerender(
      <PerpsProSizeInput
        {...createProps({
          value: '0.5',
          denomination: { unit: 'asset', symbol: 'ETH' },
          onChangeText,
        })}
      />,
    );

    expect(input).toHaveProp('value', '0.5');
    expect(input).toHaveProp('selection', { start: 3, end: 3 });
    expect(onChangeText).toHaveBeenCalledTimes(1);
    expect(onChangeText).toHaveBeenLastCalledWith('1000');
  });

  it('restores the controlled value when the parent rejects an edit', () => {
    const onChangeText = jest.fn();
    const RejectingInput = () => {
      const [value, setValue] = React.useState('1.23');
      const handleChangeText = (nextValue: string) => {
        onChangeText(nextValue);
        if ((nextValue.split('.')[1]?.length ?? 0) <= 2) {
          setValue(nextValue);
        }
      };

      return (
        <PerpsProSizeInput
          {...createProps({ value, onChangeText: handleChangeText })}
        />
      );
    };
    render(<RejectingInput />);
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    fireEvent.changeText(input, '1.234');

    expect(onChangeText).toHaveBeenLastCalledWith('1.234');
    expect(input).toHaveProp('value', '1.23');
  });

  it('resumes external value updates after blurring while disabled', () => {
    const onBlur = jest.fn();
    const { rerender } = renderInput({ value: '100', onBlur });
    const input = screen.getByTestId(ids.SIZE_INPUT);
    fireEvent(input, 'focus');

    rerender(
      <PerpsProSizeInput
        {...createProps({ value: '200', isDisabled: true, onBlur })}
      />,
    );
    fireEvent(input, 'blur');

    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '200');
    expect(onBlur).not.toHaveBeenCalled();

    rerender(
      <PerpsProSizeInput
        {...createProps({ value: '300', isDisabled: true, onBlur })}
      />,
    );
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '300');
  });

  it('ignores stale native selection after live grouping inserts a separator', () => {
    const onChangeText = jest.fn();
    const ControlledInput = () => {
      const [value, setValue] = React.useState('100');
      const handleChangeText = (nextValue: string) => {
        onChangeText(nextValue);
        setValue(nextValue);
      };

      return (
        <PerpsProSizeInput
          {...createProps({ value, onChangeText: handleChangeText })}
        />
      );
    };
    render(<ControlledInput />);
    const input = screen.getByTestId(ids.SIZE_INPUT);

    fireEvent(input, 'focus');
    fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 3, end: 3 } },
    });
    fireEvent.changeText(input, '1000');

    expect(input).toHaveProp('value', '1,000');
    expect(input).toHaveProp('selection', { start: 5, end: 5 });
    expect(onChangeText).toHaveBeenLastCalledWith('1000');

    fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 4, end: 4 } },
    });

    expect(input).toHaveProp('selection', { start: 5, end: 5 });

    fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 2, end: 2 } },
    });

    expect(input).toHaveProp('selection', { start: 2, end: 2 });
  });

  it('plays PrimaryCTA when Add funds is pressed', () => {
    const onAddFundsPress = jest.fn();
    renderInput({ onAddFundsPress });

    fireEvent.press(screen.getByTestId(ids.ADD_FUNDS_BUTTON));

    expect(onAddFundsPress).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
  });

  it('does not play Add funds haptics when the action is disabled', () => {
    renderInput({ onAddFundsPress: undefined });

    expect(screen.getByTestId(ids.ADD_FUNDS_BUTTON)).toBeDisabled();
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('disables the denomination toggle when conversion is unavailable', () => {
    renderInput({ canToggleDenomination: false });

    expect(screen.getByTestId(ids.SIZE_UNIT_BUTTON)).toBeDisabled();
  });

  it('uses the custom keyboard accessory without requesting a native Done key', () => {
    renderInput();

    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
      'inputAccessoryViewID',
      getPerpsProInputAccessoryID(ids.SIZE_INPUT),
    );
    expect(screen.getByTestId(ids.SIZE_INPUT)).not.toHaveProp('returnKeyType');
    expect(screen.getByTestId(ids.SIZE_INPUT)).not.toHaveProp(
      'onSubmitEditing',
    );
  });

  it('uses the asset symbol in field and toggle accessibility text', () => {
    renderInput({ denomination: { unit: 'asset', symbol: 'BTC' } });

    expect(screen.getByTestId(ids.SIZE_FIELD)).toHaveAccessibleName(
      'Size (BTC)',
    );
    expect(screen.getByTestId(ids.SIZE_UNIT_BUTTON)).toHaveAccessibleName(
      'Switch size denomination: BTC',
    );
  });

  it('allocates the Figma line height to the amount input', () => {
    renderInput();

    expect(screen.getByTestId(ids.SIZE_FIELD)).toHaveStyle({
      height: 78,
    });
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
      'className',
      expect.stringContaining('h-8'),
    );
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
      'textVariant',
      TextVariant.HeadingLg,
    );
  });

  it('keeps the compact slider section visible with Figma spacing', () => {
    renderInput();

    expect(screen.getByTestId(ids.SIZE_SLIDER_SECTION)).toHaveStyle({
      overflow: 'visible',
      paddingTop: 16,
      paddingBottom: 16,
      paddingLeft: 12,
      paddingRight: 12,
    });
  });

  it('uses the Figma footer row height and horizontal padding', () => {
    renderInput();

    expect(screen.getByTestId(ids.ADD_FUNDS_BUTTON)).toHaveStyle({
      height: 46,
      paddingLeft: 12,
      paddingRight: 12,
    });
  });

  it('keeps size editable when only the slider is unavailable', () => {
    const onChangeText = jest.fn();
    renderInput({
      sizeSlider: createSizeSlider({ disabled: true, maximumValue: 0 }),
      onChangeText,
    });

    fireEvent.changeText(screen.getByTestId(ids.SIZE_INPUT), '125');

    expect(onChangeText).toHaveBeenCalledWith('125');
    expect(screen.UNSAFE_getByType(host('PerpsSlider'))).toHaveProp(
      'disabled',
      true,
    );
  });

  it('passes the amount-domain slider model to PerpsSlider', () => {
    const onValueChange = jest.fn();
    const onDragEnd = jest.fn();
    renderInput({
      sizeSlider: createSizeSlider({
        value: 10,
        maximumValue: 43.55,
        onValueChange,
        onDragEnd,
      }),
    });
    const slider = screen.UNSAFE_getByType(host('PerpsSlider'));

    expect(slider).toHaveProp('value', 10);
    expect(slider).toHaveProp('maximumValue', 43.55);
    expect(slider).toHaveProp('step', 1);

    slider.props.onValueChange(20);
    slider.props.onDragEnd(20);

    expect(onValueChange).toHaveBeenCalledWith(20);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });

  it('commits the slider preview when the touch is cancelled', () => {
    const onDragCancel = jest.fn();
    renderInput({ sizeSlider: createSizeSlider({ onDragCancel }) });

    fireEvent(screen.getByTestId(ids.SIZE_SLIDER_SECTION), 'touchCancel');

    expect(onDragCancel).toHaveBeenCalledTimes(1);
  });

  it('blocks direct mutation handlers while disabled', () => {
    const onChangeText = jest.fn();
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    const onFieldPress = jest.fn();
    const onToggleDenomination = jest.fn();
    const onValueChange = jest.fn();
    const onDragEnd = jest.fn();
    const onDragCancel = jest.fn();
    const onAddFundsPress = jest.fn();
    renderInput({
      isDisabled: true,
      onChangeText,
      onFocus,
      onBlur,
      onFieldPress,
      onToggleDenomination,
      onAddFundsPress,
      sizeSlider: createSizeSlider({
        onValueChange,
        onDragEnd,
        onDragCancel,
      }),
    });

    fireEvent.press(screen.getByTestId(ids.SIZE_FIELD));
    fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));
    fireEvent.press(screen.getByTestId(ids.ADD_FUNDS_BUTTON));
    const slider = screen.UNSAFE_getByType(host('PerpsSlider'));
    const input = screen.getByTestId(ids.SIZE_INPUT);
    const sliderSection = screen.getByTestId(ids.SIZE_SLIDER_SECTION);

    input.props.onChangeText('100');
    input.props.onFocus();
    input.props.onBlur();
    input.props.onPressIn();
    slider.props.onValueChange(50);
    slider.props.onDragEnd(50);
    sliderSection.props.onTouchCancel();

    expect(input).toHaveProp('isDisabled', true);
    expect(slider).toHaveProp('disabled', true);
    expect(onChangeText).not.toHaveBeenCalled();
    expect(onFocus).not.toHaveBeenCalled();
    expect(onBlur).not.toHaveBeenCalled();
    expect(onFieldPress).not.toHaveBeenCalled();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
    expect(onDragCancel).not.toHaveBeenCalled();
    expect(onToggleDenomination).not.toHaveBeenCalled();
    expect(onAddFundsPress).not.toHaveBeenCalled();
    expect(playImpact).not.toHaveBeenCalled();
    expect(mockInputFocus).not.toHaveBeenCalled();
  });

  it('draws the size card borderless', () => {
    renderInput();

    const cardStyle = StyleSheet.flatten(
      screen.getByTestId(PerpsProOrderFormSelectorsIDs.SIZE_CARD).props.style,
    );

    expect(cardStyle.borderWidth).toBeFalsy();
  });
});
