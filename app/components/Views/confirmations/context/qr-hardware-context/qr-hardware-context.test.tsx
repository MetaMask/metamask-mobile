import React from 'react';
import { Text, View } from 'react-native';
import { userEvent } from '@testing-library/react-native';

import { ConfirmationFooterSelectorIDs } from '../../ConfirmationView.testIds';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { personalSignatureConfirmationState } from '../../../../../util/test/confirm-data-helpers';
import { Footer } from '../../components/footer';
import QRInfo from '../../components/qr-info';
// eslint-disable-next-line import-x/no-namespace
import * as Camera from './useCamera';
// eslint-disable-next-line import-x/no-namespace
import * as QRHardwareAwareness from './useQRHardwareAwareness';
import {
  QRHardwareContextProvider,
  useQRHardwareContext,
} from './qr-hardware-context';
import { QrScanRequest, QrScanRequestType } from '@metamask/eth-qr-keyring';

const mockQrScanner = {
  requestScan: jest.fn(),
  resolvePendingScan: jest.fn(),
  rejectPendingScan: jest.fn(),
};

jest.mock('../../hooks/transactions/useTransactionConfirm', () => ({
  useTransactionConfirm: jest.fn(() => ({
    onConfirm: jest.fn(),
  })),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../util/navigation/navUtils'),
  useParams: jest.fn(() => ({})),
}));

jest.mock('../../../../../core/Engine', () => ({
  controllerMessenger: {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
  rejectPendingApproval: jest.fn(),
  getQrKeyringScanner: jest.fn(() => mockQrScanner),
  context: {
    KeyringController: {
      state: {
        keyrings: [],
      },
    },
  },
}));

// Mock HardwareWallet hooks used by useConfirmActions
jest.mock('../../../../../core/HardwareWallet', () => ({
  useHardwareWallet: jest.fn(() => ({
    ensureDeviceReady: jest.fn().mockResolvedValue(true),
    showAwaitingConfirmation: jest.fn(),
    hideAwaitingConfirmation: jest.fn(),
    showHardwareWalletError: jest.fn(),
  })),
  isUserCancellation: jest.fn().mockReturnValue(false),
}));

jest.mock('../../../../../core/HardwareWallet/contexts', () => ({
  useHardwareWallet: jest.fn(() => ({
    ensureDeviceReady: jest.fn().mockResolvedValue(true),
    showAwaitingConfirmation: jest.fn(),
    hideAwaitingConfirmation: jest.fn(),
    showHardwareWalletError: jest.fn(),
    setQrScanRetryHandler: jest.fn(),
  })),
}));

jest.mock(
  '../../../../../core/HardwareWallet/hooks/useQrScanErrorForwarding',
  () => ({
    useQrScanErrorForwarding: jest.fn(() => ({
      onQRHardwareScanError: jest.fn(),
      handleScannerModalHide: jest.fn(),
    })),
  }),
);

const MockView = View;
const MockText = Text;

jest.mock('../../../../UI/QRHardware/AnimatedQRScanner', () => ({
  __esModule: true,
  default: ({ visible }: { visible: boolean }) =>
    visible ? (
      <MockView>
        <MockText>
          Scan your hardware wallet to confirm the transaction
        </MockText>
      </MockView>
    ) : null,
}));

jest.mock('../../../../UI/QRHardware/AnimatedQRCode', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../hooks/gas/useGasFeeToken');

jest.mock('../../hooks/useIsConfirmationFromLedgerAccount', () => ({
  useIsConfirmationFromLedgerAccount: jest.fn(() => false),
}));

jest.mock(
  '../../../../../core/HardwareWallet/hooks/useIsConfirmationFromQrAccount',
  () => ({
    useIsConfirmationFromQrAccount: jest.fn(() => false),
  }),
);

jest.mock('../../hooks/ui/useFullScreenConfirmation', () => ({
  useFullScreenConfirmation: jest.fn(() => ({
    isFullScreenConfirmation: true,
  })),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatch: jest.fn(),
    goBack: jest.fn(),
  }),
}));

const mockPendingScanRequest: QrScanRequest = {
  request: {
    requestId: 'c95ecc76-d6e9-4a0a-afa3-31429bc80566',
    payload: {
      type: 'eth-sign-request',
      cbor: 'a501d82550c95ecc76d6e94a0aafa331429bc8056602581f4578616d706c652060706572736f6e616c5f7369676e60206d657373616765030305d90130a2018a182cf5183cf500f500f400f4021a73eadf6d0654126f6e36f2fbc44016d788c91b82ab4c50f74e17',
    },
    requestTitle: 'Scan with your Keystone',
    requestDescription:
      'After your Keystone has signed this message, click on "Scan Keystone" to receive the signature',
  },
  type: QrScanRequestType.SIGN,
};

describe('QRHardwareContext', () => {
  const createCameraSpy = (mockedValues: {
    cameraError: string | undefined;
    hasCameraPermission: boolean;
  }) => {
    jest.spyOn(Camera, 'useCamera').mockReturnValue(mockedValues);
  };

  const createQRHardwareAwarenessSpy = (mockedValues: {
    isSigningQRObject: boolean;
    pendingScanRequest: QrScanRequest | undefined;
  }) => {
    jest
      .spyOn(QRHardwareAwareness, 'useQRHardwareAwareness')
      .mockReturnValue(mockedValues);
  };

  it('does not disable confirm button for camera permission since scanner handles it', () => {
    createCameraSpy({ cameraError: undefined, hasCameraPermission: true });
    createQRHardwareAwarenessSpy({
      isSigningQRObject: true,
      pendingScanRequest: mockPendingScanRequest,
    });
    const { getByTestId } = renderWithProvider(
      <QRHardwareContextProvider>
        <Footer />
      </QRHardwareContextProvider>,
      {
        state: personalSignatureConfirmationState,
      },
    );
    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();
  });

  it('does not invoke rejectPendingScan when request is cancelled id QR signing is not in progress', async () => {
    createCameraSpy({ cameraError: undefined, hasCameraPermission: false });
    createQRHardwareAwarenessSpy({
      isSigningQRObject: false,
      pendingScanRequest: undefined,
    });
    const { getByText } = renderWithProvider(
      <QRHardwareContextProvider>
        <Footer />
      </QRHardwareContextProvider>,
      {
        state: personalSignatureConfirmationState,
      },
    );
    await userEvent.press(getByText('Cancel'));
    expect(mockQrScanner.rejectPendingScan).toHaveBeenCalledTimes(0);
  });

  it('invokes rejectPendingScan when request is cancelled', async () => {
    createCameraSpy({ cameraError: undefined, hasCameraPermission: false });
    createQRHardwareAwarenessSpy({
      isSigningQRObject: true,
      pendingScanRequest: mockPendingScanRequest,
    });
    const { getByText } = renderWithProvider(
      <QRHardwareContextProvider>
        <Footer />
      </QRHardwareContextProvider>,
      {
        state: personalSignatureConfirmationState,
      },
    );
    await userEvent.press(getByText('Cancel'));
    expect(mockQrScanner.rejectPendingScan).toHaveBeenCalledTimes(1);
  });

  it('passes correct value of pendingScanRequest components', () => {
    createCameraSpy({ cameraError: undefined, hasCameraPermission: false });
    createQRHardwareAwarenessSpy({
      isSigningQRObject: true,
      pendingScanRequest: mockPendingScanRequest,
    });
    const { getByText } = renderWithProvider(
      <QRHardwareContextProvider>
        <QRInfo />
      </QRHardwareContextProvider>,
      {
        state: personalSignatureConfirmationState,
      },
    );
    expect(getByText('Scan with your hardware wallet')).toBeTruthy();
  });

  it('renders Confirm button when QR signing is in progress', async () => {
    createCameraSpy({ cameraError: undefined, hasCameraPermission: true });
    createQRHardwareAwarenessSpy({
      isSigningQRObject: true,
      pendingScanRequest: mockPendingScanRequest,
    });
    const { getByText } = renderWithProvider(
      <QRHardwareContextProvider>
        <>
          <Footer />
          <QRInfo />
        </>
      </QRHardwareContextProvider>,
      {
        state: personalSignatureConfirmationState,
      },
    );
    expect(getByText('Confirm')).toBeTruthy();
  });
});

describe('useQRHardwareContext', () => {
  it('should throw error is not wrapped in QRHardwareContext', () => {
    expect(() => {
      useQRHardwareContext();
    }).toThrow();
  });
});
