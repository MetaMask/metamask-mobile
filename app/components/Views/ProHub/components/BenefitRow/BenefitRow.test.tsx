import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import BenefitRow from './BenefitRow';

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
  }),
}));

const ROW_ID = 'row';

const renderRow = (props: Partial<React.ComponentProps<typeof BenefitRow>>) =>
  render(
    <BenefitRow title="Swaps" progressPercent={0} testID={ROW_ID} {...props} />,
  );

describe('BenefitRow', () => {
  it('renders the title and the header label', () => {
    const { getByTestId } = renderRow({ headerLabel: '7% APY' });

    expect(getByTestId(`${ROW_ID}-title`)).toHaveTextContent('Swaps');
    expect(getByTestId(`${ROW_ID}-header-label`)).toHaveTextContent('7% APY');
  });

  it('omits the header label when none is given', () => {
    const { queryByTestId } = renderRow({});

    expect(queryByTestId(`${ROW_ID}-header-label`)).toBeNull();
  });

  it('renders the used amount with the total and the trailing text', () => {
    const { getByTestId } = renderRow({
      used: '$240.86',
      total: '$500.00',
      trailing: '+$2.09 saved',
    });

    expect(getByTestId(`${ROW_ID}-used`)).toHaveTextContent(
      '$240.86 / $500.00',
    );
    expect(getByTestId(`${ROW_ID}-trailing`)).toHaveTextContent('+$2.09 saved');
  });

  it('renders the used amount without a total', () => {
    const { getByTestId } = renderRow({ used: '$948.86' });

    expect(getByTestId(`${ROW_ID}-used`)).toHaveTextContent(/^\$948\.86$/);
  });

  it('renders no footer when there is no used amount or trailing text', () => {
    const { queryByTestId } = renderRow({});

    expect(queryByTestId(`${ROW_ID}-used`)).toBeNull();
    expect(queryByTestId(`${ROW_ID}-trailing`)).toBeNull();
  });

  it('sets the fill width from the progress percent', () => {
    const { getByTestId } = renderRow({ progressPercent: 48 });

    expect(getByTestId(`${ROW_ID}-progress-fill`)).toHaveStyle({
      width: '48%',
    });
  });

  it('clamps the progress percent between 0 and 100', () => {
    const over = renderRow({ progressPercent: 150 });
    const under = renderRow({ progressPercent: -10 });

    expect(over.getAllByTestId(`${ROW_ID}-progress-fill`)[0]).toHaveStyle({
      width: '100%',
    });
    expect(under.getAllByTestId(`${ROW_ID}-progress-fill`)[0]).toHaveStyle({
      width: '0%',
    });
  });

  it('exposes progress bar accessibility props', () => {
    const { getByTestId } = renderRow({
      progressPercent: 40,
      accessibilityRange: { max: 500, now: 200 },
    });

    const progress = getByTestId(`${ROW_ID}-progress`);

    expect(progress.props.accessibilityRole).toBe('progressbar');
    expect(progress.props.accessibilityLabel).toBe('Swaps');
    expect(progress.props.accessibilityValue).toEqual({
      min: 0,
      max: 500,
      now: 200,
    });
  });

  it('uses the percent as the accessibility value without a range', () => {
    const { getByTestId } = renderRow({ progressPercent: 40 });

    expect(getByTestId(`${ROW_ID}-progress`).props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 40,
    });
  });

  it('calls onPress when the title is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderRow({ onPress });

    fireEvent.press(getByTestId(`${ROW_ID}-link`));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(getByTestId(`${ROW_ID}-link`).props.accessibilityRole).toBe(
      'button',
    );
  });

  it('is not a button without onPress', () => {
    const { getByTestId } = renderRow({});

    expect(
      getByTestId(`${ROW_ID}-link`).props.accessibilityRole,
    ).toBeUndefined();
  });
});
