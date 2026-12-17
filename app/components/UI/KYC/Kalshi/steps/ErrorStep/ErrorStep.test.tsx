import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import ErrorStep from './ErrorStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

describe('ErrorStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asks kyc-api for the step again', async () => {
    const onRetry = jest.fn().mockResolvedValue(undefined);
    const screen = renderWithProvider(
      <ErrorStep onBack={jest.fn()} onRetry={onRetry} />,
    );
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.getByText('Try again in a moment')).toBeOnTheScreen();
    expect(screen.getByText('Try again')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  });

  it('stays on the error page without showing an inline error when retry fails', async () => {
    const onRetry = jest.fn().mockRejectedValue(new Error('offline'));
    const screen = renderWithProvider(
      <ErrorStep onBack={jest.fn()} onRetry={onRetry} />,
    );

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
  });

  it('leaves the flow from the header', () => {
    const onBack = jest.fn();
    const screen = renderWithProvider(
      <ErrorStep onBack={onBack} onRetry={jest.fn()} />,
    );

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
