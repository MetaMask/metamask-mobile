import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { QuantityStepper } from './QuantityStepper';

const formatLabel = (n: number) => `${n} ${n === 1 ? 'pack' : 'packs'}`;

describe('QuantityStepper', () => {
  it('exposes only the current label to assistive tech', () => {
    const { getAllByText } = render(
      <QuantityStepper
        value={1}
        min={1}
        max={20}
        formatLabel={formatLabel}
        onChange={jest.fn()}
      />,
    );

    expect(getAllByText('1 pack')).toHaveLength(1);
    expect(
      getAllByText('1 pack', { includeHiddenElements: true }),
    ).toHaveLength(2);
  });

  it('calls onChange with the next value when increase is pressed', () => {
    const onChange = jest.fn();
    const { getByLabelText } = render(
      <QuantityStepper
        value={1}
        min={1}
        max={20}
        formatLabel={formatLabel}
        onChange={onChange}
      />,
    );

    fireEvent.press(getByLabelText('Increase quantity'));

    expect(onChange).toHaveBeenCalledWith(2);
  });
});
