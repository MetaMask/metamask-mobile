import React from 'react';
import { Alert } from 'react-native';
import { act, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import { MfaFlowError } from '../../../../../../util/identity/mfa/engine/errors';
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

interface AlertButton {
  text: string;
  style?: string;
  onPress?: () => void;
}

const launch = () => {
  const onBack = jest.fn();
  const screen = renderWithProvider(<SumSubStep onBack={onBack} />);
  return { ...screen, onBack };
};

const retryButtons = () => {
  const buttons = jest.mocked(Alert.alert).mock.calls[0]?.[2] as
    | AlertButton[]
    | undefined;
  return buttons ?? [];
};

describe('SumSubStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    flow.launchProviderFlow.mockResolvedValue('submitted');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the fox and launches SumSub in the app language', async () => {
    const screen = launch();

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledWith({
        vendor: 'kalshi',
        locale: 'en',
      }),
    );
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('does not ask kyc-api for the step afterwards', async () => {
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  it('offers another try when SumSub cannot open', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    const screen = launch();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't start verification",
      'Something went wrong opening identity verification. Please try again.',
      expect.any(Array),
    );
    expect(retryButtons().map((button) => button.text)).toEqual([
      'Cancel',
      'Try again',
    ]);
    expect(screen.queryByText('Start verification')).toBeNull();
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();

    retryButtons()[1]?.onPress?.();

    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(2),
    );
  });

  it('leaves the flow from the dialog', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    const screen = launch();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    retryButtons()[0]?.onPress?.();

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the flow when the user closes SumSub early', async () => {
    flow.launchProviderFlow.mockResolvedValue('abandoned');
    const screen = launch();

    await waitFor(() => expect(screen.onBack).toHaveBeenCalledTimes(1));
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('reports a submission once the user finished SumSub', async () => {
    const onSubmitted = jest.fn();
    renderWithProvider(
      <SumSubStep onBack={jest.fn()} onSubmitted={onSubmitted} />,
    );

    await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
  });

  it('does not report a submission when the user closes SumSub early', async () => {
    flow.launchProviderFlow.mockResolvedValue('abandoned');
    const onSubmitted = jest.fn();
    const onBack = jest.fn();
    renderWithProvider(
      <SumSubStep onBack={onBack} onSubmitted={onSubmitted} />,
    );

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it('offers another try when opening SumSub throws', async () => {
    let rejectLaunch: (error: unknown) => void = () => undefined;
    flow.launchProviderFlow.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLaunch = reject;
      }),
    );
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    await act(async () => {
      rejectLaunch(new Error('network'));
    });

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
  });

  it('stays on the loader when the launch is cancelled', async () => {
    let rejectLaunch: (error: unknown) => void = () => undefined;
    flow.launchProviderFlow.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLaunch = reject;
      }),
    );
    const screen = launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    await act(async () => {
      rejectLaunch(new MfaFlowError('flow_cancelled'));
    });

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.onBack).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
  });

  it('does not launch SumSub again when the step renders again', async () => {
    const screen = launch();

    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1),
    );
    screen.rerender(<SumSubStep onBack={jest.fn()} />);

    expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
  });
});
