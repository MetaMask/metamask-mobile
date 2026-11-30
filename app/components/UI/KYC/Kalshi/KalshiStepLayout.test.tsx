import React from 'react';
import { Text } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiStepLayout, {
  KalshiStepLayoutSelectorsIDs,
} from './KalshiStepLayout';

describe('KalshiStepLayout', () => {
  it('shows the Kalshi logo and the step below it', () => {
    const { getByLabelText, getByText } = renderWithProvider(
      <KalshiStepLayout onBack={jest.fn()}>
        <Text>Step content</Text>
      </KalshiStepLayout>,
    );

    expect(getByLabelText('Kalshi')).toBeOnTheScreen();
    expect(getByText('Step content')).toBeOnTheScreen();
  });

  it('goes back from the back button', () => {
    const onBack = jest.fn();
    const { getByTestId } = renderWithProvider(
      <KalshiStepLayout onBack={onBack} />,
    );

    fireEvent.press(getByTestId(KalshiStepLayoutSelectorsIDs.BACK_BUTTON));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
