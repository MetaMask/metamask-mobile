import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
} from '../kalshiRetryScreen';
import KalshiStatusScreen from './KalshiStatusScreen';

jest.mock(
  '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

describe('KalshiStatusScreen', () => {
  it('renders the final rejected screen with Got it and no secondary button', () => {
    const onPrimary = jest.fn();
    const onBack = jest.fn();
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={getKalshiRejectedScreenContent()}
        onPrimary={onPrimary}
        onBack={onBack}
      />,
    );

    expect(screen.getByText('We can’t verify your identity')).toBeOnTheScreen();
    expect(
      screen.getByText('You can’t use this feature right now.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Got it')).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.SECONDARY)).toBeNull();
    expect(screen.getByTestId(KalshiOnboardingTestIds.HERO)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders a single-reason retry screen with primary and Not now actions', () => {
    const onPrimary = jest.fn();
    const onSecondary = jest.fn();
    const onBack = jest.fn();
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={getKalshiRetryScreenContent(['poa_required'])}
        onPrimary={onPrimary}
        onSecondary={onSecondary}
        onBack={onBack}
      />,
    );

    expect(screen.getByText('One more step to verify')).toBeOnTheScreen();
    expect(
      screen.getByText('Upload proof of address to finish verifying.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Upload document')).toBeOnTheScreen();
    expect(screen.getByText('Not now')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('renders numbered checklist items for multi-reason retry screens', () => {
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={getKalshiRetryScreenContent([
          'document_resubmit',
          'invalid_phone',
        ])}
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );

    expect(screen.getByText('Let’s fix a few details')).toBeOnTheScreen();
    expect(
      screen.getByText('Fix these to finish verifying.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('1. Retake your ID photo')).toBeOnTheScreen();
    expect(
      screen.getByText('Show all four corners in good light.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('2. Check your phone number')).toBeOnTheScreen();
  });
});
