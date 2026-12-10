import React from 'react';
import { Text as MockText } from 'react-native';
import { render } from '@testing-library/react-native';
import { useRoute } from '@react-navigation/native';
import { PerpsBalanceOrderRouter } from './index';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: jest.fn(),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../Views/PerpsBalanceOrderView', () => ({
  __esModule: true,
  default: () => <MockText>balance-order-view</MockText>,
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
  const mockUseRoute = jest.mocked(useRoute);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the order sheet inside the confirmation providers for the sheet arm', () => {
    mockUseRoute.mockReturnValue({
      params: { useBottomSheet: true },
    } as ReturnType<typeof useRoute>);

    const { getByText, queryByText } = render(<PerpsBalanceOrderRouter />);

    expect(getByText('confirmation-context')).toBeOnTheScreen();
    expect(getByText('order-sheet')).toBeOnTheScreen();
    expect(queryByText('balance-order-view')).not.toBeOnTheScreen();
  });

  it('does not mount confirmation alerts because there is no pending approval', () => {
    mockUseRoute.mockReturnValue({
      params: { useBottomSheet: true },
    } as ReturnType<typeof useRoute>);

    render(<PerpsBalanceOrderRouter />);

    expect(mockUseConfirmationAlerts).not.toHaveBeenCalled();
  });

  it('renders the full-screen balance order view for the screen arm', () => {
    mockUseRoute.mockReturnValue({
      params: {},
    } as ReturnType<typeof useRoute>);

    const { getByText, queryByText } = render(<PerpsBalanceOrderRouter />);

    expect(getByText('balance-order-view')).toBeOnTheScreen();
    expect(queryByText('order-sheet')).not.toBeOnTheScreen();
  });
});
