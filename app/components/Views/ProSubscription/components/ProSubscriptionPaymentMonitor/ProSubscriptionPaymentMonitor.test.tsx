import React from 'react';
import { render } from '@testing-library/react-native';
import PaymentFailedSheet from '../PaymentFailedSheet';
import { ProvisionalPaymentTransition } from '../../utils/proSubscriptionPaymentStatus';
import ProSubscriptionPaymentMonitor from './ProSubscriptionPaymentMonitor';
import { useProSubscriptionPaymentMonitor } from '../../hooks/useProSubscriptionPaymentMonitor';

jest.mock('../../hooks/useProSubscriptionPaymentMonitor', () => ({
  useProSubscriptionPaymentMonitor: jest.fn(),
}));

jest.mock('../PaymentFailedSheet', () => {
  const mockReact = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: jest.fn(() =>
      mockReact.createElement(View, { testID: 'payment-failed-sheet' }),
    ),
  };
});

describe('ProSubscriptionPaymentMonitor', () => {
  const mockUseProSubscriptionPaymentMonitor = jest.mocked(
    useProSubscriptionPaymentMonitor,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseProSubscriptionPaymentMonitor.mockReturnValue({
      paymentFailedSheetTransition: null,
      closePaymentFailedSheet: jest.fn(),
    });
  });

  it('calls the payment monitor once', () => {
    render(<ProSubscriptionPaymentMonitor />);

    expect(mockUseProSubscriptionPaymentMonitor).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while the payment has not failed', () => {
    const { toJSON } = render(<ProSubscriptionPaymentMonitor />);

    expect(toJSON()).toBeNull();
  });

  it.each([
    ProvisionalPaymentTransition.Failed,
    ProvisionalPaymentTransition.Ended,
  ])('renders the %s sheet variant and forwards onClose', (transition) => {
    const closePaymentFailedSheet = jest.fn();
    mockUseProSubscriptionPaymentMonitor.mockReturnValue({
      paymentFailedSheetTransition: transition,
      closePaymentFailedSheet,
    });

    const { getByTestId } = render(<ProSubscriptionPaymentMonitor />);

    expect(getByTestId('payment-failed-sheet')).toBeOnTheScreen();
    expect(jest.mocked(PaymentFailedSheet).mock.calls[0][0]).toEqual({
      transition,
      onClose: closePaymentFailedSheet,
    });
  });
});
