import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { ApprovalTypes } from '../../../core/RPCMethods/RPCMethodMiddleware';
import AppConstants from '../../../core/AppConstants';
import useApprovalRequest from '../../Views/confirmations/hooks/useApprovalRequest';
import WalletScanQRCodeApproval from './WalletScanQRCodeApproval';
import { WalletScanQRCodeApprovalSelectorsIDs } from './WalletScanQRCodeApproval.testIds';

jest.mock('../../Views/confirmations/hooks/useApprovalRequest');

const mockOnConfirm = jest.fn();
const mockOnReject = jest.fn();

const mockApprovalRequest = ({
  type = ApprovalTypes.WALLET_SCAN_QR_CODE,
  origin = 'https://example.com',
  requestSource = AppConstants.REQUEST_SOURCES.IN_APP_BROWSER,
}: { type?: string; origin?: string; requestSource?: string } = {}) => {
  jest.mocked(useApprovalRequest).mockReturnValue({
    approvalRequest: { id: '1', type, origin },
    pageMeta: { url: origin, analytics: { request_source: requestSource } },
    onConfirm: mockOnConfirm,
    onReject: mockOnReject,
  } as unknown as ReturnType<typeof useApprovalRequest>);
};

const render = () =>
  renderWithProvider(<WalletScanQRCodeApproval />, {
    state: { engine: { backgroundState } },
  });

describe('WalletScanQRCodeApproval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing for other approval types', () => {
    mockApprovalRequest({ type: ApprovalTypes.WATCH_ASSET });

    const { queryByTestId } = render();

    expect(
      queryByTestId(WalletScanQRCodeApprovalSelectorsIDs.CONTAINER),
    ).toBeNull();
  });

  it('shows the host of a site in the in-app browser', () => {
    mockApprovalRequest({ origin: 'https://example.com' });

    const { getByRole, getByText, getByTestId } = render();

    expect(getByRole('header', { name: 'Scan a QR code?' })).toBeOnTheScreen();
    expect(getByText('Request from')).toBeOnTheScreen();
    expect(
      getByTestId(WalletScanQRCodeApprovalSelectorsIDs.REQUESTER),
    ).toHaveTextContent('example.com');
  });

  it.each([
    ['WalletConnect', AppConstants.REQUEST_SOURCES.WC],
    ['MetaMask SDK', AppConstants.REQUEST_SOURCES.SDK_REMOTE_CONN],
    ['MetaMask Connect', AppConstants.REQUEST_SOURCES.MM_CONNECT],
  ])(
    'shows "External app" instead of the self-reported name for %s',
    (_transport, requestSource) => {
      mockApprovalRequest({ origin: 'claimed-site.example', requestSource });

      const { getByTestId, queryByText } = render();

      expect(
        getByTestId(WalletScanQRCodeApprovalSelectorsIDs.REQUESTER),
      ).toHaveTextContent('External app');
      expect(queryByText('claimed-site.example')).toBeNull();
    },
  );

  it('confirms the request when the user continues', () => {
    mockApprovalRequest();

    const { getByTestId } = render();
    fireEvent.press(
      getByTestId(WalletScanQRCodeApprovalSelectorsIDs.CONTINUE_BUTTON),
    );

    expect(mockOnConfirm).toHaveBeenCalledWith();
    expect(mockOnReject).not.toHaveBeenCalled();
  });

  it('rejects the request when the user cancels', () => {
    mockApprovalRequest();

    const { getByTestId } = render();
    fireEvent.press(
      getByTestId(WalletScanQRCodeApprovalSelectorsIDs.CANCEL_BUTTON),
    );

    expect(mockOnReject).toHaveBeenCalledWith();
    expect(mockOnConfirm).not.toHaveBeenCalled();
  });
});
