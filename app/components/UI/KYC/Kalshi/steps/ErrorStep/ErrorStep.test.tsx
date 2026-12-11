import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import ErrorStep from './ErrorStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { VendorOnboardingController: { refreshStep: jest.fn() } },
  },
}));

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

describe('ErrorStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asks kyc-api for the step again', async () => {
    refreshStep.mockResolvedValue({ id: 'error' });
    const screen = renderWithProvider(<ErrorStep onBack={jest.fn()} />);
    expect(screen.getByText('Can’t finish setup')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    await waitFor(() =>
      expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
  });

  it('says so when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = renderWithProvider(<ErrorStep onBack={jest.fn()} />);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    expect(await screen.findByText('offline')).toBeOnTheScreen();
  });

  it('leaves the flow from the header', () => {
    const onBack = jest.fn();
    const screen = renderWithProvider(<ErrorStep onBack={onBack} />);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
