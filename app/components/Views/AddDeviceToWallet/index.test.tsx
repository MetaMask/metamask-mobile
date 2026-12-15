import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import {
  QrSyncPhases,
  QrSyncProvisioningStatuses,
} from '../../../core/QrSync/constants';
import { defaultQrSyncControllerState } from '../../../core/QrSync/QrSyncController';
import AddDeviceToWallet from './index';
import { AddDeviceToWalletTestIds } from './AddDeviceToWallet.testIds';

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: jest.fn(() => ({})),
  }),
  useTheme: () => 'light',
  Theme: { Light: 'light', Dark: 'dark' },
}));

jest.mock('../../../core/Engine', () => ({
  context: {},
}));

const mockNavigate = jest.fn();
const mockBeforeRemoveListeners = new Set<() => void>();
const mockGoBack = jest.fn(() => {
  mockBeforeRemoveListeners.forEach((listener) => listener());
});
let mockIsQrTabSwitcherOpen = false;

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      addListener: (event: string, callback: () => void) => {
        if (event === 'beforeRemove') {
          mockBeforeRemoveListeners.add(callback);
        }

        return () => {
          mockBeforeRemoveListeners.delete(callback);
        };
      },
    }),
  };
});

jest.mock('../../../core/QrSync/useIsQrTabSwitcherOpen', () => ({
  useIsQrTabSwitcherOpen: () => mockIsQrTabSwitcherOpen,
}));

jest.mock('../QRTabSwitcher', () => ({
  QRTabSwitcherScreens: { Scanner: 'Scanner' },
}));

import { createMockRouteMessenger } from '../../../util/test/mock-route-messenger';

const mockHandleScannedQrPayload = jest.fn();
const mockResetState = jest.fn();
const mockCancelSession = jest.fn();

const renderComponent = (
  qrSyncState: Partial<typeof defaultQrSyncControllerState> = {},
  completedOnboarding = false,
) =>
  renderWithProvider(<AddDeviceToWallet />, {
    routeMessenger: createMockRouteMessenger({
      'QrSyncController:resetState': mockResetState,
      'QrSyncController:cancelSession': mockCancelSession,
      'QrSyncController:handleScannedQrPayload': mockHandleScannedQrPayload,
      'QrSyncController:importRemainingSecrets': jest.fn(),
      'QrSyncController:hasPendingSecretImports': jest
        .fn()
        .mockResolvedValue(false),
      'KeyringController:getAccounts': jest.fn().mockResolvedValue([]),
    }),
    state: {
      engine: {
        backgroundState: {
          QrSyncController: {
            ...defaultQrSyncControllerState,
            ...qrSyncState,
          },
        },
      },
      onboarding: {
        completedOnboarding,
      },
    },
  });

describe('AddDeviceToWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBeforeRemoveListeners.clear();
    mockIsQrTabSwitcherOpen = false;
  });

  describe('initial render', () => {
    it('renders the back button', () => {
      const { getByTestId } = renderComponent();

      expect(getByTestId('button-icon')).toBeOnTheScreen();
    });

    it('renders the page heading', () => {
      const { getByText } = renderComponent();

      expect(
        getByText(strings('app_settings.add_device.add_device_to_wallet')),
      ).toBeOnTheScreen();
    });

    it('exposes screen and primary action testIDs', () => {
      const { getByTestId } = renderComponent();

      expect(getByTestId(AddDeviceToWalletTestIds.SCREEN)).toBeOnTheScreen();
      expect(
        getByTestId(AddDeviceToWalletTestIds.SCAN_QR_CODE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('renders the scan QR code button', () => {
      const { getByText } = renderComponent();

      expect(
        getByText(strings('app_settings.add_device.scan_qr_code_button')),
      ).toBeOnTheScreen();
    });

    it('renders the instruction titles and descriptions', () => {
      const { getByText, queryByText } = renderComponent();

      expect(
        queryByText(strings('app_settings.add_device.points.one_title')),
      ).not.toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.points.two_title')),
      ).toBeOnTheScreen();
      expect(
        getByText(
          strings('app_settings.add_device.points.two_description_prefix'),
          {
            exact: false,
          },
        ),
      ).toBeOnTheScreen();
      expect(
        getByText(
          strings('app_settings.add_device.points.two_description_path'),
        ),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.points.three_title')),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.points.three_description')),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.points.four_title')),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.points.four_description')),
      ).toBeOnTheScreen();
    });

    it('does not render DeviceAdded screen on initial load', () => {
      const { queryByText } = renderComponent();

      expect(
        queryByText(strings('app_settings.add_device.waiting_for_extension')),
      ).not.toBeOnTheScreen();
    });

    it('does not navigate to import on initial load', () => {
      renderComponent();

      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
        expect.anything(),
      );
    });
  });

  describe('back navigation', () => {
    it('calls navigation.goBack when back button is pressed', async () => {
      const { getByTestId } = renderComponent();

      fireEvent.press(getByTestId('button-icon'));

      await waitFor(() => {
        expect(mockGoBack).toHaveBeenCalled();
      });
    });

    it('cancels QR sync session when back is pressed during an active session', async () => {
      const { getByTestId } = renderComponent({
        phase: QrSyncPhases.DISPLAYING_OTP,
      });

      fireEvent.press(getByTestId('button-icon'));

      await waitFor(() => {
        expect(mockCancelSession).toHaveBeenCalledTimes(1);
        expect(mockGoBack).toHaveBeenCalled();
      });
    });

    it('resets QR sync state when the screen is removed without the header', async () => {
      renderComponent({
        phase: QrSyncPhases.DISPLAYING_OTP,
      });

      mockBeforeRemoveListeners.forEach((listener) => listener());

      await waitFor(() => {
        expect(mockResetState).toHaveBeenCalledTimes(1);
      });
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('QR scanner', () => {
    it('opens the QR scanner when scan button is pressed', () => {
      const { getByText } = renderComponent();

      fireEvent.press(
        getByText(strings('app_settings.add_device.scan_qr_code_button')),
      );

      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it('resets a stale QR sync session before opening the scanner', async () => {
      mockIsQrTabSwitcherOpen = true;

      const { getByText } = renderComponent({
        phase: QrSyncPhases.AWAITING_SYNC_READY,
      });

      fireEvent.press(
        getByText(strings('app_settings.add_device.scan_qr_code_button')),
      );

      await waitFor(() => {
        expect(mockResetState).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalled();
      });
    });

    it('navigates to the QR scanner with Scanner screen and tabber disabled', () => {
      const { getByText } = renderComponent();

      fireEvent.press(
        getByText(strings('app_settings.add_device.scan_qr_code_button')),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.QR_TAB_SWITCHER,
        expect.objectContaining({
          initialScreen: 'Scanner',
          disableTabber: true,
          origin: Routes.ONBOARDING.ADD_DEVICE_TO_WALLET,
        }),
      );
      expect(mockNavigate.mock.calls[0][1].onScanSuccess).toBeUndefined();
    });
  });

  describe('QR sync presentation', () => {
    it('shows the verification sheet when OTP is available', async () => {
      renderComponent({
        phase: QrSyncPhases.DISPLAYING_OTP,
        otp: { otp: '123456', deadline: Date.now() + 30_000 },
      });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.SHEET.ADD_DEVICE_VERIFICATION_CODE,
        );
      });
    });

    it('does not open the verification sheet while the scanner is open', async () => {
      mockIsQrTabSwitcherOpen = true;

      renderComponent({
        phase: QrSyncPhases.DISPLAYING_OTP,
        otp: { otp: '123456', deadline: Date.now() + 30_000 },
      });

      await waitFor(() => {
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.SHEET.ADD_DEVICE_VERIFICATION_CODE,
        );
      });
    });

    it('shows DeviceAdded while awaiting sync-ready', () => {
      const { getByText, getByTestId } = renderComponent({
        phase: QrSyncPhases.AWAITING_SYNC_READY,
      });

      expect(getByTestId('extension-handoff-animation')).toBeOnTheScreen();
      expect(
        getByText(strings('app_settings.add_device.waiting_for_extension')),
      ).toBeOnTheScreen();
    });

    it('shows the sync failure screen when the session failed', () => {
      const { getByText, queryByText } = renderComponent({
        phase: QrSyncPhases.FAILED,
        error: {
          code: 'CHANNEL_DISCONNECTED',
          message: 'Sync failed',
        },
      });

      expect(
        getByText(strings('app_settings.add_device.connection_lost_title')),
      ).toBeOnTheScreen();
      expect(queryByText('Sync failed')).toBeNull();
      expect(
        queryByText(strings('app_settings.add_device.add_device_to_wallet')),
      ).toBeNull();
    });

    it('cancels QR sync when back is pressed on the waiting screen without goBack', async () => {
      const { getByTestId } = renderComponent({
        phase: QrSyncPhases.AWAITING_SYNC_READY,
      });

      fireEvent.press(getByTestId('device-added-back-button'));

      await waitFor(() => {
        expect(mockCancelSession).toHaveBeenCalledTimes(1);
      });
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('QR sync import navigation', () => {
    const pendingSecretImports = {
      version: 1 as const,
      wallets: [
        {
          id: 'wallet:test' as `wallet:${string}`,
          type: 'mnemonic' as const,
          value: [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6],
          metadata: { name: 'Wallet 1' },
          groups: [
            {
              id: 'wallet:test/0' as `wallet:${string}/${string}`,
              groupIndex: 0,
              metadata: { name: 'Account 1', pinned: false, hidden: false },
            },
          ],
        },
      ],
    };

    it('navigates to import when awaiting password with pending secrets', async () => {
      renderComponent({
        provisioningStatus: QrSyncProvisioningStatuses.AWAITING_PASSWORD,
        pendingSecretImports,
      });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
          {
            initialStep: 2,
            qrSyncImport: true,
          },
          { pop: true },
        );
      });
    });

    it('navigates to import after sync completes while secrets are still pending', async () => {
      renderComponent({
        phase: QrSyncPhases.COMPLETED,
        provisioningStatus: QrSyncProvisioningStatuses.AWAITING_PASSWORD,
        pendingSecretImports,
      });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
          {
            initialStep: 2,
            qrSyncImport: true,
          },
          { pop: true },
        );
      });
    });

    it('keeps QR sync secrets when the screen is removed for import', () => {
      renderComponent({
        provisioningStatus: QrSyncProvisioningStatuses.AWAITING_PASSWORD,
        pendingSecretImports,
      });

      mockBeforeRemoveListeners.forEach((listener) => listener());

      expect(mockResetState).not.toHaveBeenCalled();
    });

    it('keeps provisioning metadata when the screen is removed during Phase C', () => {
      renderComponent({
        provisioningStatus: QrSyncProvisioningStatuses.SECRETS_IMPORTED,
        provisioningMetadata: pendingSecretImports,
        pendingSecretImports: null,
      });

      mockBeforeRemoveListeners.forEach((listener) => listener());

      expect(mockResetState).not.toHaveBeenCalled();
    });

    it('does not navigate to import when sync failed with stale secret data', async () => {
      renderComponent({
        phase: QrSyncPhases.FAILED,
        pendingSecretImports,
        error: {
          code: 'SYNC_FAILED',
          message: 'Sync failed',
        },
      });

      await waitFor(() => {
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
          expect.anything(),
        );
      });
    });
  });
});
