import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import SumSubStep from './SumSubStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../utils/toSumSubLocale', () => ({
  toSumSubLocale: () => 'en',
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        launchProviderFlow: jest.fn(),
      },
    },
  },
}));

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const launch = () => {
  const screen = renderWithProvider(<SumSubStep onBack={jest.fn()} />);
  fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
  return screen;
};

describe('SumSubStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flow.launchProviderFlow.mockResolvedValue('submitted');
  });

  it('launches SumSub in the app language', async () => {
    launch();

    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledWith({
        vendor: 'kalshi',
        locale: 'en',
      }),
    );
  });

  it('does not ask kyc-api for the step afterwards', async () => {
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  it('says so when SumSub could not finish', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    const screen = launch();

    expect(
      await screen.findByText('SumSub could not finish.'),
    ).toBeOnTheScreen();
  });

  it('stays quiet when the user closes SumSub early', async () => {
    flow.launchProviderFlow.mockResolvedValue('abandoned');
    const screen = launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
  });
});
