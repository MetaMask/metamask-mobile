import React from 'react';
import { Text } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiOtpLayout, {
  KalshiOtpLayoutSelectorsIDs,
} from './KalshiOtpLayout';

describe('KalshiOtpLayout', () => {
  it('shows the Kalshi logo and the step below it', () => {
    const { getByLabelText, getByText } = renderWithProvider(
      <KalshiOtpLayout onBack={jest.fn()}>
        <Text>Step content</Text>
      </KalshiOtpLayout>,
    );

    expect(getByLabelText('Kalshi')).toBeOnTheScreen();
    expect(getByText('Step content')).toBeOnTheScreen();
  });

  it('goes back from the back button', () => {
    const onBack = jest.fn();
    const { getByTestId } = renderWithProvider(
      <KalshiOtpLayout onBack={onBack} />,
    );

    fireEvent.press(getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
