import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KycPendingV2SelectorsIDs } from '../../../Views/Status/KycPendingV2';
import WaitingStep from './WaitingStep';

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

const advance = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe('WaitingStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    refreshStep.mockResolvedValue('decision');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps asking kyc-api while the decision is pending', async () => {
    renderWithProvider(<WaitingStep onBack={jest.fn()} />);

    await advance(5000);
    await advance(5000);

    expect(refreshStep).toHaveBeenCalledTimes(2);
    expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
  });

  it('slows the polling down as the wait goes on', async () => {
    renderWithProvider(<WaitingStep onBack={jest.fn()} />);

    for (let i = 0; i < 12; i += 1) {
      await advance(5000);
    }
    expect(refreshStep).toHaveBeenCalledTimes(12);

    await advance(10000);
    expect(refreshStep).toHaveBeenCalledTimes(12);
    await advance(5000);
    expect(refreshStep).toHaveBeenCalledTimes(13);
  });

  it('stops asking once the page closes', async () => {
    const screen = renderWithProvider(<WaitingStep onBack={jest.fn()} />);

    screen.unmount();
    await advance(20000);

    expect(refreshStep).not.toHaveBeenCalled();
  });

  it('lets the user leave and come back later', () => {
    const onBack = jest.fn();
    const screen = renderWithProvider(<WaitingStep onBack={onBack} />);

    fireEvent.press(
      screen.getByTestId(KycPendingV2SelectorsIDs.COME_BACK_LATER_BUTTON),
    );

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
