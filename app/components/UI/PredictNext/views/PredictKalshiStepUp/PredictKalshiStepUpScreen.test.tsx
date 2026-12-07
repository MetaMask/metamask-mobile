import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../../KYC/Kalshi/KalshiOnboarding.testIds';
import { PredictKalshiStepUpScreen } from './PredictKalshiStepUpScreen';

const render = () => {
  const onClose = jest.fn();
  const onContinue = jest.fn();
  const view = renderWithProvider(
    <PredictKalshiStepUpScreen onClose={onClose} onContinue={onContinue} />,
  );
  return { ...view, onClose, onContinue };
};

describe('PredictKalshiStepUpScreen', () => {
  it('explains the extra check before sending the person to KYC', () => {
    const view = render();

    expect(
      view.getByText(strings('kyc.kalshi_onboarding.sumsub_retry_title')),
    ).toBeOnTheScreen();
    expect(
      view.getByText(strings('kyc.kalshi_onboarding.sumsub_retry_body'), {
        exact: false,
      }),
    ).toBeOnTheScreen();

    fireEvent.press(view.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(view.onContinue).toHaveBeenCalledTimes(1);
    expect(view.onClose).not.toHaveBeenCalled();
  });

  it('leaves the refused operation from Not now and the header back', () => {
    const view = render();

    fireEvent.press(view.getByTestId(KalshiOnboardingTestIds.SECONDARY));
    fireEvent.press(view.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(view.onClose).toHaveBeenCalledTimes(2);
    expect(view.onContinue).not.toHaveBeenCalled();
  });
});
