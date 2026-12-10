import React from 'react';
import { Text as MockText } from 'react-native';
import { render } from '@testing-library/react-native';
import { PerpsBalanceOrderRouter } from './index';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../Views/PerpsOrderView', () => ({
  __esModule: true,
  default: () => <MockText>order-sheet</MockText>,
}));

jest.mock('../../../Views/confirmations/context/confirmation-context', () => ({
  ConfirmationContextProvider: ({
    children,
  }: {
    children: React.ReactNode;
  }) => (
    <>
      <MockText>confirmation-context</MockText>
      {children}
    </>
  ),
}));

jest.mock(
  '../../../Views/confirmations/components/confirmation-asset-polling-provider/confirmation-asset-polling-provider',
  () => ({
    ConfirmationAssetPollingProvider: ({
      children,
    }: {
      children: React.ReactNode;
    }) => <>{children}</>,
  }),
);

jest.mock('../../../Views/confirmations/context/qr-hardware-context', () => ({
  QRHardwareContextProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

const mockUseConfirmationAlerts = jest.fn(() => []);
jest.mock(
  '../../../Views/confirmations/hooks/alerts/useConfirmationAlerts',
  () => ({
    __esModule: true,
    default: () => mockUseConfirmationAlerts(),
  }),
);

describe('PerpsBalanceOrderRouter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the order sheet inside the confirmation providers', () => {
    const { getByText } = render(<PerpsBalanceOrderRouter />);

    expect(getByText('confirmation-context')).toBeOnTheScreen();
    expect(getByText('order-sheet')).toBeOnTheScreen();
  });

  it('does not mount confirmation alerts because there is no pending approval', () => {
    render(<PerpsBalanceOrderRouter />);

    expect(mockUseConfirmationAlerts).not.toHaveBeenCalled();
  });
});
