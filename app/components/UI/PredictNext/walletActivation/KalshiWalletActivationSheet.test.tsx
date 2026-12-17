import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { KalshiWalletActivationSheet } from './KalshiWalletActivationSheet';
import { KalshiWalletActivationTestIds as ids } from './KalshiWalletActivation.testIds';
import type { KalshiWalletActivation } from './useKalshiWalletActivation';

const address = '0xcDe7CE585799F1FCA8a37C7599935ea275819B9c';
const renderSheet = (state: KalshiWalletActivation['state']) => {
  const activation: KalshiWalletActivation = {
    state,
    activate: jest.fn(),
    retry: jest.fn(),
  };
  const onDismiss = jest.fn();
  const view = render(
    <KalshiWalletActivationSheet
      activation={activation}
      walletAddress={address}
      onDismiss={onDismiss}
    />,
  );
  return { ...view, activation, onDismiss };
};
describe('KalshiWalletActivationSheet', () => {
  it('activates the displayed wallet', () => {
    const { getByTestId, activation } = renderSheet({
      step: 'wallet',
      busy: false,
      retryable: false,
    });
    fireEvent.press(getByTestId(ids.ACTIVATE));
    expect(activation.activate).toHaveBeenCalledTimes(1);
  });
  it('dismisses the wallet step when the user presses Not now', async () => {
    const { getByTestId, onDismiss } = renderSheet({
      step: 'wallet',
      busy: false,
      retryable: false,
    });

    await act(async () => {
      fireEvent.press(getByTestId(ids.NOT_NOW));
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
  it('displays progress while activating', () => {
    const { getByTestId } = renderSheet({
      step: 'working',
      busy: true,
      retryable: false,
    });
    expect(getByTestId(ids.WORKING)).toBeOnTheScreen();
  });
  it('closes the completed sheet', () => {
    const { getByTestId, onDismiss } = renderSheet({
      step: 'done',
      busy: false,
      retryable: false,
    });
    fireEvent.press(getByTestId(ids.CLOSE));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
  it('retries a retryable failure', () => {
    const { getByTestId, activation } = renderSheet({
      step: 'error',
      busy: false,
      retryable: true,
      message: 'generic',
    });
    fireEvent.press(getByTestId(ids.TRY_AGAIN));
    expect(activation.retry).toHaveBeenCalledTimes(1);
  });
  it('does not offer retry for a permanent failure', () => {
    const { queryByTestId } = renderSheet({
      step: 'error',
      busy: false,
      retryable: false,
      message: 'unsupported',
    });
    expect(queryByTestId(ids.TRY_AGAIN)).toBeNull();
  });
});
