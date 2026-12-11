import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import BenefitHeader from './BenefitHeader';

describe('BenefitHeader', () => {
  it('shows the title', () => {
    const { getByTestId } = render(
      <BenefitHeader title="Money" testID="header" />,
    );

    expect(getByTestId('header-title')).toHaveTextContent('Money');
  });

  it('shows the label at the right of the title', () => {
    const { getByTestId } = render(
      <BenefitHeader title="Money" headerLabel="7% APY" testID="header" />,
    );

    expect(getByTestId('header-header-label')).toHaveTextContent('7% APY');
  });

  it('shows no label when none is given', () => {
    const { queryByTestId } = render(
      <BenefitHeader title="Money" testID="header" />,
    );

    expect(queryByTestId('header-header-label')).toBeNull();
  });

  it('calls onPress when the title is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <BenefitHeader
        title="Money"
        onPress={onPress}
        testID="header"
        linkTestID="header-link"
      />,
    );

    fireEvent.press(getByTestId('header-link'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is not a button without onPress', () => {
    const { getByTestId } = render(
      <BenefitHeader title="Money" testID="header" linkTestID="header-link" />,
    );

    expect(getByTestId('header-link').props.accessibilityRole).toBeUndefined();
  });
});
